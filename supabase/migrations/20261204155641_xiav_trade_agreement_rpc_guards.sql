-- Final authorization guard pass for XiAV trade agreement actions.
-- Every privileged function requires auth.uid(), uses a fixed search_path,
-- validates the buyer/supplier role, and checks the expected prior state.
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

revoke all on function private.select_trade_offer(uuid) from public, anon, authenticated;
revoke all on function private.respond_trade_agreement(uuid,boolean,text) from public, anon, authenticated;
revoke all on function private.confirm_trade_agreement(uuid) from public, anon, authenticated;
revoke all on function private.dispatch_trade_agreement(uuid) from public, anon, authenticated;
revoke all on function private.confirm_trade_receipt(uuid) from public, anon, authenticated;
revoke all on function private.cancel_trade_agreement(uuid,text) from public, anon, authenticated;
grant execute on function private.select_trade_offer(uuid) to authenticated;
grant execute on function private.respond_trade_agreement(uuid,boolean,text) to authenticated;
grant execute on function private.confirm_trade_agreement(uuid) to authenticated;
grant execute on function private.dispatch_trade_agreement(uuid) to authenticated;
grant execute on function private.confirm_trade_receipt(uuid) to authenticated;
grant execute on function private.cancel_trade_agreement(uuid,text) to authenticated;
