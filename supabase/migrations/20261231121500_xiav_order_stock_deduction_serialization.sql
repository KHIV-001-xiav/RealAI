-- Serialize every stock-decreasing movement for a workspace/product pair.
-- This makes the final stock check in the trigger safe when separate orders
-- for the same product are confirmed at nearly the same time.

create or replace function private.guard_trade_reserved_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
begin
  if new.quantity_delta >= 0 then
    return new;
  end if;

  -- Preserve the established listing-row lock order, then take a transaction
  -- advisory lock. The advisory lock also covers products with no network
  -- listing, where the row lock below would otherwise select nothing.
  perform 1
  from public.business_supply_listings l
  where l.organization_id = new.organization_id
    and l.product_id = new.product_id
  for update;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'xiav-stock:' || new.organization_id::text || ':' || new.product_id::text,
      0
    )
  );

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
$function$;

-- The order row lock makes retries for one order safe. Grouping lines by
-- product also guarantees one sale movement per order/product, matching the
-- unique stock_movements_order_sale_uidx index.
create or replace function public.confirm_order(p_order_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
  v_item record;
  v_on_hand numeric(14,3);
  v_existing_sale_quantity numeric(14,3);
  v_stock_changed boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to confirm an order.'
      using errcode = '28000';
  end if;

  select *
    into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'That order could not be found in your workspaces.'
      using errcode = '22023';
  end if;

  select om.role, org.is_archived
    into v_role, v_archived
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = v_order.organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to confirm orders in this workspace.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if v_order.status in ('confirmed', 'fulfilled') then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'status', v_order.status,
      'stock_updated', false,
      'already_confirmed', true
    );
  end if;

  if v_order.status is distinct from 'draft'
     and v_order.status is distinct from 'processing' then
    raise exception 'Only a draft or processing order can be confirmed.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.organization_id = v_order.organization_id
  ) then
    raise exception 'An empty order cannot be confirmed.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.organization_id = v_order.organization_id
      and oi.product_id is null
  ) then
    raise exception 'An order line is missing its product and cannot update stock.'
      using errcode = '22023';
  end if;

  for v_item in
    select
      oi.product_id,
      sum(oi.quantity)::numeric(14,3) as quantity,
      min(oi.product_name_snapshot) as product_name_snapshot
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.organization_id = v_order.organization_id
    group by oi.product_id
    order by oi.product_id
  loop
    -- Reconcile each product independently. Preserve an exact prior
    -- deduction, insert a missing one, and reject any mismatched quantity.
    select sm.quantity_delta
      into v_existing_sale_quantity
    from public.stock_movements sm
    where sm.organization_id = v_order.organization_id
      and sm.order_id = v_order.id
      and sm.product_id = v_item.product_id
      and sm.movement_type = 'sale';

    if found then
      if v_existing_sale_quantity <> -v_item.quantity then
        raise exception 'This order already has a stock deduction that does not match its product quantity. Contact support before retrying.'
          using errcode = '23514';
      end if;
      continue;
    end if;

    select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
      into v_on_hand
    from public.stock_movements sm
    where sm.organization_id = v_order.organization_id
      and sm.product_id = v_item.product_id;

    if v_on_hand < v_item.quantity then
      raise exception 'Not enough stock for %. On hand: %, needed: %.',
        v_item.product_name_snapshot, v_on_hand, v_item.quantity
        using errcode = '22023';
    end if;

    insert into public.stock_movements (
      organization_id, product_id, order_id, movement_type,
      quantity_delta, note, recorded_by
    )
    values (
      v_order.organization_id,
      v_item.product_id,
      v_order.id,
      'sale',
      -v_item.quantity,
      'Stock sold when order ' || v_order.order_number || ' was confirmed.',
      v_user_id
    );

    v_stock_changed := true;
  end loop;

  update public.orders
    set status = 'confirmed',
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'confirmed',
    'stock_updated', v_stock_changed,
    'already_confirmed', false
  );
end;
$function$;
