-- XiAV two-sided trade agreement workflow.
-- This release adds quote selection, supplier acceptance, buyer confirmation,
-- dispatch acknowledgement, and buyer receipt confirmation.
-- Inventory is reserved after supplier acceptance and deducted only after
-- the buyer confirms physical receipt. No payment or courier integration runs here.

alter table public.business_supply_listings
  drop constraint if exists business_supply_listings_available_quantity_check;
alter table public.business_supply_listings
  drop constraint if exists business_supply_listings_minimum_available;
alter table public.business_supply_listings
  add constraint business_supply_listings_available_nonnegative
    check (available_quantity >= 0),
  add constraint business_supply_listings_minimum_when_active
    check (
      is_active is false
      or (available_quantity > 0 and minimum_order_quantity <= available_quantity)
    );

create table public.trade_agreements (
  id uuid primary key default gen_random_uuid(),
  agreement_number text not null unique default (
    'XTA-' || to_char(timezone('utc', now()), 'YYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  demand_id uuid not null references public.demand_requests(id) on delete restrict,
  demand_match_id uuid not null references public.demand_matches(id) on delete restrict,
  offer_id uuid not null unique references public.supplier_offers(id) on delete restrict,
  listing_id uuid not null references public.business_supply_listings(id) on delete restrict,
  buyer_user_id uuid not null references auth.users(id) on delete restrict,
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  product_name_snapshot text not null
    check (char_length(product_name_snapshot) between 1 and 180),
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null check (char_length(unit) between 1 and 24),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  currency character(3) not null check (currency ~ '^[A-Z]{3}$'),
  lead_time_days integer not null check (lead_time_days between 0 and 365),
  status text not null default 'awaiting_supplier'
    check (status in (
      'awaiting_supplier', 'awaiting_buyer', 'confirmed', 'dispatched',
      'completed', 'supplier_declined', 'buyer_cancelled', 'supplier_cancelled'
    )),
  buyer_note text not null default '' check (char_length(buyer_note) <= 500),
  supplier_note text not null default '' check (char_length(supplier_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  supplier_responded_at timestamptz,
  buyer_confirmed_at timestamptz,
  dispatched_at timestamptz,
  received_at timestamptz
);

create index trade_agreements_supplier_status
  on public.trade_agreements (supplier_organization_id, status, created_at desc);
create index trade_agreements_buyer_status
  on public.trade_agreements (buyer_user_id, status, created_at desc);
create index trade_agreements_listing_reservations
  on public.trade_agreements (listing_id, status)
  where status in ('awaiting_buyer', 'confirmed', 'dispatched');
create unique index trade_agreements_one_active_per_demand
  on public.trade_agreements (demand_id)
  where status in ('awaiting_supplier', 'awaiting_buyer', 'confirmed', 'dispatched');

alter table public.trade_agreements enable row level security;
revoke all on table public.trade_agreements from public, anon, authenticated;
grant select (
  id, agreement_number, demand_id, demand_match_id, offer_id, listing_id,
  supplier_organization_id, product_name_snapshot, quantity, unit, unit_price,
  currency, lead_time_days, status, buyer_note, supplier_note, created_at,
  updated_at, supplier_responded_at, buyer_confirmed_at, dispatched_at, received_at
) on public.trade_agreements to authenticated;

create policy trade_agreements_participant_read
on public.trade_agreements
for select to authenticated
using (
  buyer_user_id = (select auth.uid())
  or private.is_network_workspace_member(supplier_organization_id)
);

alter table public.network_notifications
  add column trade_agreement_id uuid
    references public.trade_agreements(id) on delete set null;
alter table public.network_notifications
  drop constraint network_notifications_event_type_check;
alter table public.network_notifications
  add constraint network_notifications_event_type_check
  check (event_type in (
    'demand_matched', 'supplier_quotation_received', 'trade_agreement_update'
  ));
grant select (trade_agreement_id)
  on public.network_notifications to authenticated;
create index network_notifications_trade_agreement
  on public.network_notifications (trade_agreement_id)
  where trade_agreement_id is not null;

CREATE OR REPLACE FUNCTION private.match_demand_to_listing(p_demand_id uuid, p_listing_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    )::numeric(14,3) as available_quantity,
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
    and greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    ) > 0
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
        then 'Unreserved listed quantity covers your request'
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
    demand_id, listing_id, organization_id, match_score, match_reasons
  )
  values (
    v_demand.id, v_listing.listing_id, v_listing.organization_id,
    v_score, v_reasons
  )
  on conflict (demand_id, listing_id) do nothing;
end;
$function$


CREATE OR REPLACE FUNCTION private.guard_supplier_offer_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_available_quantity numeric(14,3);
  v_minimum_order_quantity numeric(14,3);
  v_currency character(3);
begin
  select
    greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    ),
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

  if v_available_quantity <= 0
     or new.offered_quantity > v_available_quantity then
    raise exception 'The offer quantity exceeds unreserved supply.'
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
$function$


CREATE OR REPLACE FUNCTION private.guard_trade_reserved_stock_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
begin
  if new.quantity_delta >= 0 then
    return new;
  end if;

  perform 1
  from public.business_supply_listings l
  where l.organization_id = new.organization_id
    and l.product_id = new.product_id
  for update;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if v_on_hand + new.quantity_delta < 0 then
    raise exception 'This stock movement would make recorded inventory negative.'
      using errcode = '23514';
  end if;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  join public.business_supply_listings l
    on l.id = ta.listing_id
  where l.organization_id = new.organization_id
    and l.product_id = new.product_id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand + new.quantity_delta < v_reserved then
    raise exception 'This stock is reserved for an accepted XiAV trade agreement.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$


CREATE OR REPLACE FUNCTION private.guard_business_supply_listing_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_recorded_stock numeric(14,3);
begin
  if new.is_active is not true then
    return new;
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if new.available_quantity <= 0
     or new.available_quantity > greatest(v_recorded_stock, 0) then
    raise exception
      'Active supply must be positive and cannot exceed recorded inventory.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$


CREATE OR REPLACE FUNCTION private.reconcile_network_listing_stock(p_organization_id uuid, p_product_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      set available_quantity = 0,
          is_active = false,
          updated_at = now()
    where l.organization_id = p_organization_id
      and l.product_id = p_product_id;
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
$function$


CREATE OR REPLACE FUNCTION private.select_trade_offer(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_offer record;
  v_agreement_id uuid;
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select
    so.id as offer_id,
    so.demand_match_id,
    so.demand_id,
    so.listing_id,
    so.organization_id,
    so.offered_quantity,
    so.unit_price,
    so.currency,
    so.lead_time_days,
    so.status as offer_status,
    dr.user_id as buyer_user_id,
    dr.status as demand_status,
    dr.unit as demand_unit,
    l.product_name,
    l.product_unit,
    l.is_active as listing_active,
    bp.is_published,
    bp.accepts_demand
  into v_offer
  from public.supplier_offers so
  join public.demand_matches dm
    on dm.id = so.demand_match_id
   and dm.demand_id = so.demand_id
   and dm.listing_id = so.listing_id
   and dm.organization_id = so.organization_id
  join public.demand_requests dr
    on dr.id = so.demand_id
  join public.business_supply_listings l
    on l.id = so.listing_id
   and l.organization_id = so.organization_id
  join public.business_network_profiles bp
    on bp.organization_id = so.organization_id
  where so.id = p_offer_id
  for update of so, dr;

  if not found then
    raise exception 'trade-offer-unavailable';
  end if;
  if v_offer.offer_status <> 'sent' then
    raise exception 'trade-offer-unavailable';
  end if;
  if v_offer.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_offer.demand_status <> 'open' then
    raise exception 'trade-demand-closed';
  end if;
  if v_offer.listing_active is not true
     or v_offer.is_published is not true
     or v_offer.accepts_demand is not true then
    raise exception 'trade-supplier-unavailable';
  end if;
  if v_offer.demand_unit is distinct from v_offer.product_unit then
    raise exception 'trade-unit-mismatch';
  end if;
  if exists (
    select 1
    from public.organization_members om
    where om.organization_id = v_offer.organization_id
      and om.user_id = v_user_id
  ) then
    raise exception 'trade-own-business-match';
  end if;
  if exists (
    select 1
    from public.trade_agreements ta
    where ta.demand_id = v_offer.demand_id
      and ta.status in ('awaiting_supplier', 'awaiting_buyer', 'confirmed', 'dispatched')
  ) then
    raise exception 'trade-demand-already-selected';
  end if;

  insert into public.trade_agreements (
    demand_id, demand_match_id, offer_id, listing_id,
    buyer_user_id, supplier_organization_id, product_name_snapshot,
    quantity, unit, unit_price, currency, lead_time_days, status
  )
  values (
    v_offer.demand_id, v_offer.demand_match_id, v_offer.offer_id,
    v_offer.listing_id, v_user_id, v_offer.organization_id,
    v_offer.product_name, v_offer.offered_quantity,
    v_offer.demand_unit, v_offer.unit_price, v_offer.currency,
    v_offer.lead_time_days, 'awaiting_supplier'
  )
  returning id into v_agreement_id;

  return v_agreement_id;
exception
  when unique_violation then
    raise exception 'trade-demand-already-selected';
end;
$function$


CREATE OR REPLACE FUNCTION private.respond_trade_agreement(p_agreement_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_role text;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_free numeric(14,3);
  v_note text := coalesce(btrim(p_note), '');
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;
  if p_accept is null or char_length(v_note) > 500 then
    raise exception 'trade-invalid-response';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-not-awaiting-supplier';
  end if;
  if v_agreement.status <> 'awaiting_supplier' then
    raise exception 'trade-not-awaiting-supplier';
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_agreement.supplier_organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager') then
    raise exception 'trade-supplier-manager-required';
  end if;

  if p_accept is false then
    update public.trade_agreements
      set status = 'supplier_declined',
          supplier_note = v_note,
          supplier_responded_at = now(),
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
    and organization_id = v_agreement.supplier_organization_id
  for update;

  if not found or v_listing.is_active is not true then
    raise exception 'trade-supply-no-longer-active';
  end if;

  if not exists (
    select 1 from public.business_network_profiles bp
    where bp.organization_id = v_agreement.supplier_organization_id
      and bp.is_published is true
      and bp.accepts_demand is true
  ) then
    raise exception 'trade-supplier-paused';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  v_free := least(v_listing.available_quantity, greatest(v_on_hand, 0)) - v_reserved;
  if v_free < v_agreement.quantity or v_on_hand - v_reserved < v_agreement.quantity then
    raise exception 'trade-stock-insufficient';
  end if;

  update public.trade_agreements
    set status = 'awaiting_buyer',
        supplier_note = v_note,
        supplier_responded_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  return p_agreement_id;
end;
$function$


CREATE OR REPLACE FUNCTION private.confirm_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.status <> 'awaiting_buyer' then
    raise exception 'trade-not-awaiting-buyer';
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
  for update;

  if not found then
    raise exception 'trade-listing-missing';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand < v_reserved or v_listing.available_quantity < v_reserved then
    raise exception 'trade-reservation-no-longer-covered';
  end if;

  update public.trade_agreements
    set status = 'confirmed',
        buyer_confirmed_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  update public.demand_requests
    set status = 'closed',
        updated_at = now()
  where id = v_agreement.demand_id;

  return p_agreement_id;
end;
$function$


CREATE OR REPLACE FUNCTION private.dispatch_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-not-confirmed';
  end if;
  if v_agreement.status <> 'confirmed' then
    raise exception 'trade-not-confirmed';
  end if;

  if not exists (
    select 1
    from public.organization_members om
    where om.organization_id = v_agreement.supplier_organization_id
      and om.user_id = v_user_id
      and om.role in ('owner', 'admin', 'manager')
  ) then
    raise exception 'trade-supplier-manager-required';
  end if;

  update public.trade_agreements
    set status = 'dispatched',
        dispatched_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  return p_agreement_id;
end;
$function$


CREATE OR REPLACE FUNCTION private.confirm_trade_receipt(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_on_hand numeric(14,3);
  v_reserved_others numeric(14,3);
  v_new_available numeric(14,3);
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.status <> 'dispatched' then
    raise exception 'trade-not-dispatched';
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
    and organization_id = v_agreement.supplier_organization_id
  for update;

  if not found then
    raise exception 'trade-listing-missing';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved_others
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.id <> v_agreement.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand < v_agreement.quantity
     or v_listing.available_quantity < v_agreement.quantity
     or (v_on_hand - v_agreement.quantity) < v_reserved_others then
    raise exception 'trade-reserved-stock-changed';
  end if;

  v_new_available := greatest(0, v_listing.available_quantity - v_agreement.quantity);
  if v_new_available < v_reserved_others then
    raise exception 'trade-listing-reservation-conflict';
  end if;

  update public.business_supply_listings
    set available_quantity = v_new_available,
        minimum_order_quantity = case
          when v_new_available > 0 then least(minimum_order_quantity, v_new_available)
          else minimum_order_quantity
        end,
        is_active = (v_new_available > 0),
        updated_at = now()
  where id = v_listing.id;

  update public.trade_agreements
    set status = 'completed',
        received_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  insert into public.stock_movements (
    organization_id, product_id, movement_type, quantity_delta, note, recorded_by
  )
  values (
    v_listing.organization_id,
    v_listing.product_id,
    'sale',
    -v_agreement.quantity,
    left('XiAV trade ' || v_agreement.agreement_number ||
      ' received and confirmed by buyer.', 1000),
    v_user_id
  );

  return p_agreement_id;
end;
$function$


CREATE OR REPLACE FUNCTION private.cancel_trade_agreement(p_agreement_id uuid, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_role text;
  v_note text := coalesce(btrim(p_note), '');
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'trade-invalid-note';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-agreement-not-found';
  end if;

  if v_user_id = v_agreement.buyer_user_id
     and v_agreement.status in ('awaiting_supplier', 'awaiting_buyer') then
    update public.trade_agreements
      set status = 'buyer_cancelled',
          buyer_note = v_note,
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_agreement.supplier_organization_id
    and om.user_id = v_user_id;

  if v_role in ('owner', 'admin', 'manager')
     and v_agreement.status = 'awaiting_buyer' then
    update public.trade_agreements
      set status = 'supplier_cancelled',
          supplier_note = v_note,
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  raise exception 'trade-cannot-cancel-current-state';
end;
$function$


CREATE OR REPLACE FUNCTION private.notify_trade_agreement_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business_name text;
  v_message text;
begin
  select bp.public_name
    into v_business_name
  from public.business_network_profiles bp
  where bp.organization_id = new.supplier_organization_id;

  if tg_op = 'INSERT' then
    v_message := left(
      'The buyer selected your quotation for ' || new.quantity::text || ' ' ||
      new.unit || ' of ' || new.product_name_snapshot || ' at ' ||
      new.unit_price::text || ' ' || new.currency || ' per unit. Review and accept or decline.',
      500
    );

    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'A buyer selected your quotation',
      v_message, new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

    return new;
  end if;

  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'awaiting_buyer' then
    v_message := left(
      coalesce(v_business_name, 'The supplier') ||
      ' accepted your quotation for ' || new.quantity::text || ' ' ||
      new.unit || ' of ' || new.product_name_snapshot ||
      '. Confirm the order to complete the agreement.',
      500
    );
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier accepted your quotation',
      v_message, new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'supplier_declined' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier declined the quotation request',
      left(coalesce(v_business_name, 'The supplier') || ' cannot accept this quotation. You can select another available offer.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'confirmed' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer confirmed the trade agreement',
      left('Agreement ' || new.agreement_number || ' is confirmed. The agreed quantity is reserved. Mark dispatch only after the goods leave your control.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'dispatched' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier marked the goods as dispatched',
      left('The supplier marked agreement ' || new.agreement_number || ' as dispatched. Confirm receipt only after the goods have physically arrived.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'completed' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer confirmed receipt of the goods',
      left('Agreement ' || new.agreement_number || ' is complete. XiAV recorded the stock deduction for ' || new.quantity::text || ' ' || new.unit || '.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'buyer_cancelled' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer cancelled the trade request',
      left('The buyer cancelled agreement ' || new.agreement_number || '. Any held supply is now available again.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'supplier_cancelled' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier cancelled the accepted quotation',
      left(coalesce(v_business_name, 'The supplier') || ' cancelled agreement ' || new.agreement_number || '. You may choose another available supplier.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );
  end if;

  return new;
end;
$function$


CREATE OR REPLACE FUNCTION public.select_trade_offer(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.select_trade_offer(p_offer_id);
$function$


CREATE OR REPLACE FUNCTION public.respond_trade_agreement(p_agreement_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.respond_trade_agreement(p_agreement_id, p_accept, p_note);
$function$


CREATE OR REPLACE FUNCTION public.confirm_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.confirm_trade_agreement(p_agreement_id);
$function$


CREATE OR REPLACE FUNCTION public.dispatch_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.dispatch_trade_agreement(p_agreement_id);
$function$


CREATE OR REPLACE FUNCTION public.confirm_trade_receipt(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.confirm_trade_receipt(p_agreement_id);
$function$


CREATE OR REPLACE FUNCTION public.cancel_trade_agreement(p_agreement_id uuid, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.cancel_trade_agreement(p_agreement_id, p_note);
$function$


revoke all on function private.match_demand_to_listing(uuid,uuid) from public, anon, authenticated;
revoke all on function private.guard_supplier_offer_insert() from public, anon, authenticated;
revoke all on function private.guard_trade_reserved_stock_movement() from public, anon, authenticated;
revoke all on function private.guard_business_supply_listing_stock() from public, anon, authenticated;
revoke all on function private.reconcile_network_listing_stock(uuid,uuid) from public, anon, authenticated;
revoke all on function private.select_trade_offer(uuid) from public, anon, authenticated;
revoke all on function private.respond_trade_agreement(uuid,boolean,text) from public, anon, authenticated;
revoke all on function private.confirm_trade_agreement(uuid) from public, anon, authenticated;
revoke all on function private.dispatch_trade_agreement(uuid) from public, anon, authenticated;
revoke all on function private.confirm_trade_receipt(uuid) from public, anon, authenticated;
revoke all on function private.cancel_trade_agreement(uuid,text) from public, anon, authenticated;
revoke all on function private.notify_trade_agreement_status() from public, anon, authenticated;

grant execute on function private.select_trade_offer(uuid) to authenticated;
grant execute on function private.respond_trade_agreement(uuid,boolean,text) to authenticated;
grant execute on function private.confirm_trade_agreement(uuid) to authenticated;
grant execute on function private.dispatch_trade_agreement(uuid) to authenticated;
grant execute on function private.confirm_trade_receipt(uuid) to authenticated;
grant execute on function private.cancel_trade_agreement(uuid,text) to authenticated;

revoke all on function public.select_trade_offer(uuid) from public, anon;
revoke all on function public.respond_trade_agreement(uuid,boolean,text) from public, anon;
revoke all on function public.confirm_trade_agreement(uuid) from public, anon;
revoke all on function public.dispatch_trade_agreement(uuid) from public, anon;
revoke all on function public.confirm_trade_receipt(uuid) from public, anon;
revoke all on function public.cancel_trade_agreement(uuid,text) from public, anon;
grant execute on function public.select_trade_offer(uuid) to authenticated;
grant execute on function public.respond_trade_agreement(uuid,boolean,text) to authenticated;
grant execute on function public.confirm_trade_agreement(uuid) to authenticated;
grant execute on function public.dispatch_trade_agreement(uuid) to authenticated;
grant execute on function public.confirm_trade_receipt(uuid) to authenticated;
grant execute on function public.cancel_trade_agreement(uuid,text) to authenticated;

drop trigger if exists stock_movements_guard_trade_reservations on public.stock_movements;
create trigger stock_movements_guard_trade_reservations
before insert on public.stock_movements
for each row execute function private.guard_trade_reserved_stock_movement();

drop trigger if exists trade_agreements_notify_status on public.trade_agreements;
create trigger trade_agreements_notify_status
after insert or update of status on public.trade_agreements
for each row execute function private.notify_trade_agreement_status();
