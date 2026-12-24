-- Pickup, drop-off and rider base coordinates for map directions.
-- Existing landmark text stays. Public token pages still return only job data.

alter table public.organizations
  add column if not exists pickup_landmark text;
alter table public.organizations
  add column if not exists pickup_latitude numeric(9,6);
alter table public.organizations
  add column if not exists pickup_longitude numeric(9,6);

alter table public.organizations
  drop constraint if exists organizations_pickup_landmark_length;
alter table public.organizations
  add constraint organizations_pickup_landmark_length
  check (pickup_landmark is null or char_length(pickup_landmark) <= 180);

alter table public.organizations
  drop constraint if exists organizations_pickup_latitude_check;
alter table public.organizations
  add constraint organizations_pickup_latitude_check
  check (pickup_latitude is null or pickup_latitude between -90 and 90);

alter table public.organizations
  drop constraint if exists organizations_pickup_longitude_check;
alter table public.organizations
  add constraint organizations_pickup_longitude_check
  check (pickup_longitude is null or pickup_longitude between -180 and 180);

alter table public.orders
  add column if not exists dropoff_latitude numeric(9,6);
alter table public.orders
  add column if not exists dropoff_longitude numeric(9,6);

alter table public.delivery_jobs
  add column if not exists pickup_latitude numeric(9,6);
alter table public.delivery_jobs
  add column if not exists pickup_longitude numeric(9,6);
alter table public.delivery_jobs
  add column if not exists dropoff_latitude numeric(9,6);
alter table public.delivery_jobs
  add column if not exists dropoff_longitude numeric(9,6);
alter table public.delivery_jobs
  add column if not exists rider_latitude numeric(9,6);
alter table public.delivery_jobs
  add column if not exists rider_longitude numeric(9,6);

grant update (pickup_landmark, pickup_latitude, pickup_longitude)
  on public.organizations to authenticated;
grant update (dropoff_latitude, dropoff_longitude)
  on public.orders to authenticated;
grant update (
  pickup_latitude, pickup_longitude, dropoff_latitude, dropoff_longitude,
  rider_latitude, rider_longitude
) on public.delivery_jobs to authenticated;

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
    'item_count', v_job.item_count,
    'pickup_latitude', v_job.pickup_latitude,
    'pickup_longitude', v_job.pickup_longitude,
    'dropoff_latitude', v_job.dropoff_latitude,
    'dropoff_longitude', v_job.dropoff_longitude,
    'rider_latitude', v_job.rider_latitude,
    'rider_longitude', v_job.rider_longitude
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
    'shop_longitude', v_org.pickup_longitude
  );
end;
$function$;
