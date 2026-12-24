-- Confirming an order deducts stock in the same transaction.
-- Cancelling a confirmed or fulfilled order restores that stock.
-- Draft orders still do not change inventory.

create unique index if not exists stock_movements_order_sale_uidx
  on public.stock_movements (order_id, product_id)
  where order_id is not null and movement_type = 'sale';

create unique index if not exists stock_movements_order_return_uidx
  on public.stock_movements (order_id, product_id)
  where order_id is not null and movement_type = 'return';

create or replace function public.confirm_order(p_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
  v_item record;
  v_on_hand numeric(14,3);
  v_existing integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to confirm an order.'
      using errcode = '28000';
  end if;

  select * into v_order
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

  if v_order.status = 'confirmed' or v_order.status = 'fulfilled' then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'status', v_order.status,
      'stock_updated', false,
      'already_confirmed', true
    );
  end if;

  if v_order.status is distinct from 'draft' and v_order.status is distinct from 'processing' then
    raise exception 'Only a draft or processing order can be confirmed.'
      using errcode = '22023';
  end if;

  select count(*) into v_existing
  from public.stock_movements
  where order_id = v_order.id
    and movement_type = 'sale';

  if v_existing = 0 then
    for v_item in
      select product_id, quantity, product_name_snapshot
      from public.order_items
      where order_id = v_order.id
        and organization_id = v_order.organization_id
    loop
      if v_item.product_id is null then
        raise exception 'An order line is missing its product and cannot update stock.'
          using errcode = '22023';
      end if;

      select coalesce(sum(quantity_delta), 0)
        into v_on_hand
      from public.stock_movements
      where organization_id = v_order.organization_id
        and product_id = v_item.product_id;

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
    end loop;
  end if;

  update public.orders
    set status = 'confirmed',
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'confirmed',
    'stock_updated', true,
    'already_confirmed', false
  );
end;
$function$;

create or replace function public.fulfill_order(p_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to fulfil an order.'
      using errcode = '28000';
  end if;

  select * into v_order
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
    raise exception 'You do not have permission to fulfil orders in this workspace.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if v_order.status = 'fulfilled' then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'status', 'fulfilled',
      'already_fulfilled', true
    );
  end if;

  if v_order.status is distinct from 'confirmed' then
    raise exception 'Confirm the order and update stock before marking it fulfilled.'
      using errcode = '22023';
  end if;

  update public.orders
    set status = 'fulfilled',
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'fulfilled',
    'already_fulfilled', false
  );
end;
$function$;

create or replace function public.cancel_order(p_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
  v_item record;
  v_sale_qty numeric(14,3);
  v_return_exists integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to cancel an order.'
      using errcode = '28000';
  end if;

  select * into v_order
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
    raise exception 'You do not have permission to cancel orders in this workspace.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'status', 'cancelled',
      'stock_restored', false,
      'already_cancelled', true
    );
  end if;

  if v_order.status not in ('draft', 'processing', 'confirmed', 'fulfilled') then
    raise exception 'That order cannot be cancelled.'
      using errcode = '22023';
  end if;

  for v_item in
    select product_id, quantity
    from public.order_items
    where order_id = v_order.id
      and organization_id = v_order.organization_id
  loop
    if v_item.product_id is null then
      continue;
    end if;

    select coalesce(sum(abs(quantity_delta)), 0)
      into v_sale_qty
    from public.stock_movements
    where order_id = v_order.id
      and product_id = v_item.product_id
      and movement_type = 'sale';

    if v_sale_qty > 0 then
      select count(*) into v_return_exists
      from public.stock_movements
      where order_id = v_order.id
        and product_id = v_item.product_id
        and movement_type = 'return';

      if v_return_exists = 0 then
        insert into public.stock_movements (
          organization_id, product_id, order_id, movement_type,
          quantity_delta, note, recorded_by
        )
        values (
          v_order.organization_id,
          v_item.product_id,
          v_order.id,
          'return',
          v_sale_qty,
          'Stock restored when order ' || v_order.order_number || ' was cancelled.',
          v_user_id
        );
      end if;
    end if;
  end loop;

  update public.orders
    set status = 'cancelled',
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', 'cancelled',
    'stock_restored', v_order.status in ('confirmed', 'fulfilled'),
    'already_cancelled', false
  );
end;
$function$;

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_payment_status text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to record a payment status.'
      using errcode = '28000';
  end if;

  if p_payment_status not in ('unpaid', 'partially_paid', 'paid', 'refunded', 'under_review') then
    raise exception 'Choose a valid payment status.'
      using errcode = '22023';
  end if;

  select * into v_order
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
    raise exception 'You do not have permission to update payment status in this workspace.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'A cancelled order cannot receive a payment update.'
      using errcode = '22023';
  end if;

  update public.orders
    set payment_status = p_payment_status,
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_status', p_payment_status
  );
end;
$function$;

revoke all on function public.confirm_order(uuid) from public, anon, authenticated;
revoke all on function public.fulfill_order(uuid) from public, anon, authenticated;
revoke all on function public.cancel_order(uuid) from public, anon, authenticated;
revoke all on function public.record_order_payment(uuid, text) from public, anon, authenticated;

grant execute on function public.confirm_order(uuid) to authenticated;
grant execute on function public.fulfill_order(uuid) to authenticated;
grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.record_order_payment(uuid, text) to authenticated;

grant update (status, payment_status, updated_at) on public.orders to authenticated;
