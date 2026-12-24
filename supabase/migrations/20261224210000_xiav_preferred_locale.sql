-- Additive language preference for XiAV.
-- Users keep a personal locale. Shops keep a default locale for public token pages.
-- No existing columns, tables, policies or grants are dropped.

alter table public.profiles
  add column if not exists preferred_locale text not null default 'en';

alter table public.profiles
  drop constraint if exists profiles_preferred_locale_check;

alter table public.profiles
  add constraint profiles_preferred_locale_check
  check (preferred_locale in ('en', 'lg', 'sw'));

alter table public.organizations
  add column if not exists default_locale text not null default 'en';

alter table public.organizations
  drop constraint if exists organizations_default_locale_check;

alter table public.organizations
  add constraint organizations_default_locale_check
  check (default_locale in ('en', 'lg', 'sw'));

grant update (preferred_locale) on public.profiles to authenticated;
grant update (default_locale) on public.organizations to authenticated;

create or replace function public.get_public_receipt(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_org_name text;
  v_shop_locale text;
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

  select name, coalesce(default_locale, 'en')
    into v_org_name, v_shop_locale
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
    'items', v_items,
    'shop_locale', v_shop_locale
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
  v_org public.organizations%rowtype;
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

  select * into v_org from public.organizations where id = v_order.organization_id;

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
    'business_name', v_org.name,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'needs_delivery', v_order.needs_delivery,
    'receipt_sent', v_order.receipt_sent_at is not null,
    'buyer_confirmed', v_order.buyer_confirmed_at is not null or v_order.auto_completed_at is not null,
    'disputed', v_order.disputed_at is not null,
    'delivery_status', v_job.status,
    'items', v_items,
    'shop_landmark', v_org.pickup_landmark,
    'shop_latitude', v_org.pickup_latitude,
    'shop_longitude', v_org.pickup_longitude,
    'shop_locale', coalesce(v_org.default_locale, 'en')
  );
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
  v_shop_locale text;
  v_order_number text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_job from public.delivery_jobs where public_token = p_token;
  if not found or v_job.status = 'cancelled' then
    return null;
  end if;

  select name, coalesce(default_locale, 'en')
    into v_org_name, v_shop_locale
  from public.organizations
  where id = v_job.organization_id;
  select order_number into v_order_number from public.orders where id = v_job.order_id;

  return jsonb_build_object(
    'business_name', v_org_name,
    'order_number', v_order_number,
    'status', v_job.status,
    'pickup_landmark', v_job.pickup_landmark,
    'dropoff_landmark', v_job.dropoff_landmark,
    'item_count', v_job.item_count,
    'pickup_latitude', v_job.pickup_latitude,
    'pickup_longitude', v_job.pickup_longitude,
    'dropoff_latitude', v_job.dropoff_latitude,
    'dropoff_longitude', v_job.dropoff_longitude,
    'rider_latitude', v_job.rider_latitude,
    'rider_longitude', v_job.rider_longitude,
    'shop_locale', v_shop_locale
  );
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
  v_shop_locale text;
  v_supplier_name text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_po from public.purchase_orders where public_token = p_token;
  if not found or v_po.status in ('drafted', 'waiting_ok', 'cancelled') then
    return null;
  end if;

  select name, coalesce(default_locale, 'en')
    into v_org_name, v_shop_locale
  from public.organizations
  where id = v_po.organization_id;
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
    'expected_delivery_date', v_po.expected_delivery_date,
    'shop_locale', v_shop_locale
  );
end;
$function$;
