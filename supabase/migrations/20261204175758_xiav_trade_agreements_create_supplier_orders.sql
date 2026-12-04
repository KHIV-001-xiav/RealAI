-- Connect accepted XiAV Trade Network agreements to the supplier Orders register.
-- A buyer-confirmed agreement creates one confirmed sales order in the supplier
-- workspace. The order remains unpaid until the business separately records payment.
-- Buyer receipt confirmation marks the order fulfilled and records the stock sale.

alter table public.trade_agreements
  add column order_number text,
  add constraint trade_agreements_order_number_check
    check (order_number is null or char_length(order_number) between 1 and 80),
  add constraint trade_agreements_id_supplier_unique
    unique (id, supplier_organization_id);

alter table public.orders
  add column trade_agreement_id uuid,
  add constraint orders_trade_agreement_same_workspace
    foreign key (trade_agreement_id, organization_id)
    references public.trade_agreements (id, supplier_organization_id)
    on delete restrict;

create unique index orders_trade_agreement_uidx
  on public.orders (trade_agreement_id)
  where trade_agreement_id is not null;

grant select (order_number)
  on public.trade_agreements to authenticated;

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

  -- Convert the buyer-confirmed agreement into a supplier-side sales order.
  -- customer_id stays NULL because the buyer has not consented to share contact
  -- details with the supplier. The trade-agreement reference remains visible
  -- to both parties; order rows themselves remain supplier-workspace scoped.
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
    unit_price,
    line_total
  )
  values (
    v_agreement.supplier_organization_id,
    v_order_id,
    v_listing.product_id,
    v_agreement.product_name_snapshot,
    v_agreement.quantity,
    v_agreement.unit_price,
    v_order_total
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

create or replace function private.confirm_trade_receipt(p_agreement_id uuid)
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
  v_reserved_others numeric(14,3);
  v_new_available numeric(14,3);
  v_order_id uuid;
  v_order_status text;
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

  select o.id, o.status
    into v_order_id, v_order_status
  from public.orders o
  where o.trade_agreement_id = v_agreement.id
    and o.organization_id = v_agreement.supplier_organization_id
  for update;

  if not found or v_order_status <> 'confirmed' then
    raise exception 'trade-order-missing-or-invalid';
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

  -- Only receipt confirmation completes the ordinary supplier-side sales order.
  update public.orders
    set status = 'fulfilled',
        updated_at = now()
  where id = v_order_id
    and organization_id = v_agreement.supplier_organization_id;

  insert into public.stock_movements (
    organization_id, product_id, movement_type, quantity_delta, note, recorded_by
  )
  values (
    v_listing.organization_id,
    v_listing.product_id,
    'sale',
    -v_agreement.quantity,
    left('XiAV trade ' || v_agreement.agreement_number ||
      ' received and confirmed by buyer; supplier order ' ||
      coalesce(v_agreement.order_number, 'not available') || '.', 1000),
    v_user_id
  );

  return p_agreement_id;
end;
$function$;

notify pgrst, 'reload schema';
