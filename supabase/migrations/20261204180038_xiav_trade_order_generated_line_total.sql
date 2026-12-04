-- order_items.line_total is GENERATED ALWAYS from round(quantity * unit_price, 2).
-- The order creation function must omit it from INSERT statements.

create or replace function private.confirm_trade_agreement(p_agreement_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_order_id uuid;
  v_order_number text;
  v_order_total numeric(14,2);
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
    into v_reserved
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand < v_reserved or v_listing.available_quantity < v_reserved then
    raise exception 'trade-reservation-no-longer-covered';
  end if;

  v_order_number :=
    'ORD-' || upper(substr(replace(v_agreement.id::text, '-', ''), 1, 12));
  v_order_total := round(v_agreement.quantity * v_agreement.unit_price, 2);

  insert into public.orders (
    organization_id,
    order_number,
    customer_id,
    status,
    payment_status,
    currency,
    total_amount,
    notes,
    trade_agreement_id
  )
  values (
    v_agreement.supplier_organization_id,
    v_order_number,
    null,
    'confirmed',
    'unpaid',
    v_agreement.currency,
    v_order_total,
    left(
      'Created automatically from XiAV Trade Network agreement ' ||
      v_agreement.agreement_number ||
      '. Buyer contact details remain private; coordinate fulfilment through the Trade Network.',
      4000
    ),
    v_agreement.id
  )
  returning id into v_order_id;

  insert into public.order_items (
    organization_id,
    order_id,
    product_id,
    product_name_snapshot,
    quantity,
    unit_price
  )
  values (
    v_agreement.supplier_organization_id,
    v_order_id,
    v_listing.product_id,
    v_agreement.product_name_snapshot,
    v_agreement.quantity,
    v_agreement.unit_price
  );

  update public.trade_agreements
    set status = 'confirmed',
        order_number = v_order_number,
        buyer_confirmed_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  update public.demand_requests
    set status = 'closed',
        updated_at = now()
  where id = v_agreement.demand_id;

  return p_agreement_id;
end;
$function$;
