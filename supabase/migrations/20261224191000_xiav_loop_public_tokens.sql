-- Public token pages and order-loop helpers.
-- Token lookups return only the minimum fields. Guessing a token must not
-- reveal another business. Functions use a fixed empty search_path.

create or replace function private.xiav_new_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

revoke all on function private.xiav_new_token() from public, anon, authenticated;

create or replace function private.xiav_token_ok(p_token text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_token is not null
    and char_length(p_token) between 32 and 80
    and p_token ~ '^[a-f0-9]+$';
$$;

revoke all on function private.xiav_token_ok(text) from public, anon, authenticated;

create or replace function public.ensure_order_public_links(p_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_role text;
  v_receipt text;
  v_track text;
  v_number text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'That order could not be found in your workspaces.' using errcode = '22023';
  end if;

  select om.role into v_role
  from public.organization_members as om
  where om.organization_id = v_order.organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to prepare this receipt.' using errcode = '42501';
  end if;

  v_receipt := coalesce(
    v_order.receipt_token,
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  );
  v_track := coalesce(
    v_order.track_token,
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  );
  v_number := coalesce(
    v_order.receipt_number,
    'R-' || to_char(timezone('Africa/Kampala', now()), 'YYYYMMDD') || '-' || upper(substr(replace(v_order.id::text, '-', ''), 1, 6))
  );

  update public.orders
    set receipt_token = v_receipt,
        track_token = v_track,
        receipt_number = v_number,
        updated_at = now()
  where id = v_order.id
    and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'receipt_token', v_receipt,
    'track_token', v_track,
    'receipt_number', v_number
  );
end;
$function$;

create or replace function public.get_public_receipt(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_org_name text;
  v_items jsonb;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_order
  from public.orders
  where receipt_token = p_token
    and status in ('confirmed', 'processing', 'fulfilled');

  if not found then
    return null;
  end if;

  select name into v_org_name
  from public.organizations
  where id = v_order.organization_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', oi.product_name_snapshot,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price,
    'line_total', oi.line_total
  ) order by oi.created_at), '[]'::jsonb)
    into v_items
  from public.order_items as oi
  where oi.order_id = v_order.id
    and oi.organization_id = v_order.organization_id;

  return jsonb_build_object(
    'receipt_number', v_order.receipt_number,
    'business_name', v_org_name,
    'order_number', v_order.order_number,
    'payment_status', v_order.payment_status,
    'currency', v_order.currency,
    'total_amount', v_order.total_amount,
    'created_at', v_order.created_at,
    'items', v_items
  );
end;
$function$;

create or replace function public.get_public_track(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_org_name text;
  v_job public.delivery_jobs%rowtype;
  v_items jsonb;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_order from public.orders where track_token = p_token;
  if not found or v_order.status = 'cancelled' then
    return null;
  end if;

  select name into v_org_name from public.organizations where id = v_order.organization_id;

  select * into v_job
  from public.delivery_jobs
  where order_id = v_order.id
    and organization_id = v_order.organization_id
    and status <> 'cancelled'
  order by created_at desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', oi.product_name_snapshot,
    'quantity', oi.quantity
  ) order by oi.created_at), '[]'::jsonb)
    into v_items
  from public.order_items as oi
  where oi.order_id = v_order.id
    and oi.organization_id = v_order.organization_id;

  return jsonb_build_object(
    'business_name', v_org_name,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'needs_delivery', v_order.needs_delivery,
    'receipt_sent', v_order.receipt_sent_at is not null,
    'buyer_confirmed', v_order.buyer_confirmed_at is not null or v_order.auto_completed_at is not null,
    'disputed', v_order.disputed_at is not null,
    'delivery_status', v_job.status,
    'items', v_items
  );
end;
$function$;

create or replace function public.buyer_confirm_receipt(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
begin
  if not private.xiav_token_ok(p_token) then
    raise exception 'That tracking link is not valid.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where track_token = p_token for update;
  if not found then
    raise exception 'That tracking link is not valid.' using errcode = '22023';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'This order was cancelled.' using errcode = '22023';
  end if;
  if v_order.disputed_at is not null then
    raise exception 'This order has a reported problem. The shop will follow up.' using errcode = '22023';
  end if;
  if v_order.status not in ('confirmed', 'processing', 'fulfilled') then
    raise exception 'This order is not ready to confirm yet.' using errcode = '22023';
  end if;

  update public.orders
    set buyer_confirmed_at = coalesce(buyer_confirmed_at, now()),
        status = 'fulfilled',
        updated_at = now()
  where id = v_order.id;

  return jsonb_build_object('ok', true, 'status', 'fulfilled', 'already_confirmed', v_order.buyer_confirmed_at is not null);
end;
$function$;

create or replace function public.buyer_report_problem(p_token text, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if not private.xiav_token_ok(p_token) then
    raise exception 'That tracking link is not valid.' using errcode = '22023';
  end if;
  if char_length(v_note) < 3 then
    raise exception 'Please say what went wrong.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where track_token = p_token for update;
  if not found or v_order.status = 'cancelled' then
    raise exception 'That tracking link is not valid.' using errcode = '22023';
  end if;

  update public.orders
    set disputed_at = coalesce(disputed_at, now()),
        dispute_note = v_note,
        updated_at = now()
  where id = v_order.id;

  insert into public.shop_activity (organization_id, kind, title, detail, href, resource_type, resource_id)
  values (
    v_order.organization_id,
    'needs_you',
    'A buyer reported a problem',
    v_note,
    '/dashboard/orders',
    'order',
    v_order.id
  );

  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.get_public_delivery(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job public.delivery_jobs%rowtype;
  v_org_name text;
  v_order_number text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_job from public.delivery_jobs where public_token = p_token;
  if not found or v_job.status = 'cancelled' then
    return null;
  end if;

  select name into v_org_name from public.organizations where id = v_job.organization_id;
  select order_number into v_order_number from public.orders where id = v_job.order_id;

  return jsonb_build_object(
    'business_name', v_org_name,
    'order_number', v_order_number,
    'status', v_job.status,
    'pickup_landmark', v_job.pickup_landmark,
    'dropoff_landmark', v_job.dropoff_landmark,
    'customer_phone', v_job.customer_phone,
    'item_count', v_job.item_count
  );
end;
$function$;

create or replace function public.rider_update_delivery(p_token text, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_job public.delivery_jobs%rowtype;
begin
  if not private.xiav_token_ok(p_token) then
    raise exception 'That delivery link is not valid.' using errcode = '22023';
  end if;
  if p_status not in ('picked_up', 'delivered') then
    raise exception 'Choose picked up or delivered.' using errcode = '22023';
  end if;

  select * into v_job from public.delivery_jobs where public_token = p_token for update;
  if not found or v_job.status = 'cancelled' then
    raise exception 'That delivery link is not valid.' using errcode = '22023';
  end if;

  if p_status = 'picked_up' then
    if v_job.status = 'delivered' then
      return jsonb_build_object('ok', true, 'status', v_job.status);
    end if;
    update public.delivery_jobs
      set status = 'picked_up',
          picked_up_at = coalesce(picked_up_at, now()),
          updated_at = now()
    where id = v_job.id;
    return jsonb_build_object('ok', true, 'status', 'picked_up');
  end if;

  update public.delivery_jobs
    set status = 'delivered',
        picked_up_at = coalesce(picked_up_at, now()),
        delivered_at = coalesce(delivered_at, now()),
        updated_at = now()
  where id = v_job.id;

  return jsonb_build_object('ok', true, 'status', 'delivered');
end;
$function$;

create or replace function public.get_public_supply(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_po public.purchase_orders%rowtype;
  v_org_name text;
  v_supplier_name text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_po from public.purchase_orders where public_token = p_token;
  if not found or v_po.status in ('drafted', 'waiting_ok', 'cancelled') then
    return null;
  end if;

  select name into v_org_name from public.organizations where id = v_po.organization_id;
  select name into v_supplier_name from public.shop_suppliers where id = v_po.supplier_id;

  return jsonb_build_object(
    'business_name', v_org_name,
    'supplier_name', v_supplier_name,
    'po_number', v_po.po_number,
    'status', v_po.status,
    'product_name', v_po.product_name_snapshot,
    'quantity', v_po.quantity,
    'unit', v_po.unit_snapshot,
    'unit_price', v_po.unit_price,
    'currency', v_po.currency,
    'expected_delivery_date', v_po.expected_delivery_date
  );
end;
$function$;

create or replace function public.supplier_respond_purchase_order(
  p_token text,
  p_action text,
  p_delivery_date date default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_po public.purchase_orders%rowtype;
begin
  if not private.xiav_token_ok(p_token) then
    raise exception 'That supply link is not valid.' using errcode = '22023';
  end if;
  if p_action not in ('accept', 'decline') then
    raise exception 'Choose accept or decline.' using errcode = '22023';
  end if;

  select * into v_po from public.purchase_orders where public_token = p_token for update;
  if not found or v_po.status not in ('sent', 'accepted', 'declined') then
    raise exception 'That supply link is not valid.' using errcode = '22023';
  end if;
  if v_po.status in ('accepted', 'declined', 'received') then
    return jsonb_build_object('ok', true, 'status', v_po.status, 'already_answered', true);
  end if;

  if p_action = 'accept' then
    if p_delivery_date is null then
      raise exception 'Choose a delivery date.' using errcode = '22023';
    end if;
    update public.purchase_orders
      set status = 'accepted',
          expected_delivery_date = p_delivery_date,
          supplier_note = left(btrim(coalesce(p_note, '')), 500),
          accepted_at = now(),
          updated_at = now()
    where id = v_po.id;
    insert into public.shop_activity (organization_id, kind, title, detail, href, resource_type, resource_id)
    values (
      v_po.organization_id, 'needs_you',
      'Supplier accepted ' || v_po.po_number,
      'They plan to deliver on ' || p_delivery_date::text || '. Tap Received when the goods arrive.',
      '/dashboard/supplies', 'purchase_order', v_po.id
    );
    return jsonb_build_object('ok', true, 'status', 'accepted');
  end if;

  update public.purchase_orders
    set status = 'declined',
        supplier_note = left(btrim(coalesce(p_note, '')), 500),
        declined_at = now(),
        updated_at = now()
  where id = v_po.id;

  insert into public.shop_activity (organization_id, kind, title, detail, href, resource_type, resource_id)
  values (
    v_po.organization_id, 'needs_you',
    'Supplier declined ' || v_po.po_number,
    'XiAV can suggest the next supplier for this item.',
    '/dashboard/supplies', 'purchase_order', v_po.id
  );

  return jsonb_build_object('ok', true, 'status', 'declined');
end;
$function$;

create or replace function public.complete_due_buyer_orders(p_organization_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_days integer;
  v_count integer := 0;
  v_order record;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.organization_members
    where organization_id = p_organization_id and user_id = v_user_id
  ) then
    raise exception 'You cannot update that business.' using errcode = '42501';
  end if;

  select buyer_confirm_days into v_days
  from public.organizations
  where id = p_organization_id;
  v_days := coalesce(v_days, 3);

  for v_order in
    select o.id
    from public.orders as o
    join public.delivery_jobs as j
      on j.order_id = o.id
     and j.organization_id = o.organization_id
     and j.status = 'delivered'
    where o.organization_id = p_organization_id
      and o.status in ('confirmed', 'processing')
      and o.buyer_confirmed_at is null
      and o.auto_completed_at is null
      and o.disputed_at is null
      and j.delivered_at is not null
      and j.delivered_at <= now() - make_interval(days => v_days)
  loop
    update public.orders
      set status = 'fulfilled',
          auto_completed_at = now(),
          updated_at = now()
    where id = v_order.id
      and organization_id = p_organization_id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.ensure_order_public_links(uuid) from public, anon, authenticated;
revoke all on function public.get_public_receipt(text) from public, anon, authenticated;
revoke all on function public.get_public_track(text) from public, anon, authenticated;
revoke all on function public.buyer_confirm_receipt(text) from public, anon, authenticated;
revoke all on function public.buyer_report_problem(text, text) from public, anon, authenticated;
revoke all on function public.get_public_delivery(text) from public, anon, authenticated;
revoke all on function public.rider_update_delivery(text, text) from public, anon, authenticated;
revoke all on function public.get_public_supply(text) from public, anon, authenticated;
revoke all on function public.supplier_respond_purchase_order(text, text, date, text) from public, anon, authenticated;
revoke all on function public.complete_due_buyer_orders(uuid) from public, anon, authenticated;

grant execute on function public.ensure_order_public_links(uuid) to authenticated;
grant execute on function public.complete_due_buyer_orders(uuid) to authenticated;
grant execute on function public.get_public_receipt(text) to anon, authenticated;
grant execute on function public.get_public_track(text) to anon, authenticated;
grant execute on function public.buyer_confirm_receipt(text) to anon, authenticated;
grant execute on function public.buyer_report_problem(text, text) to anon, authenticated;
grant execute on function public.get_public_delivery(text) to anon, authenticated;
grant execute on function public.rider_update_delivery(text, text) to anon, authenticated;
grant execute on function public.get_public_supply(text) to anon, authenticated;
grant execute on function public.supplier_respond_purchase_order(text, text, date, text) to anon, authenticated;
