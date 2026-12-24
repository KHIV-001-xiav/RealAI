-- Additive personalisation for XiAV.
-- Profile photo, shop logo, chosen name, business type, favourite apps,
-- voice, accent, text size and notification preferences.
-- No existing columns, tables, policies or grants are dropped.

alter table public.profiles
  add column if not exists display_name text;

alter table public.profiles
  add column if not exists avatar_url text;

alter table public.profiles
  add column if not exists favourite_apps text[] not null default '{}';

alter table public.profiles
  add column if not exists voice_preference jsonb not null default '{}'::jsonb;

alter table public.profiles
  add column if not exists accent text not null default 'blue';

alter table public.profiles
  add column if not exists text_size text not null default 'normal';

alter table public.profiles
  add column if not exists notification_prefs jsonb not null default '{"new_orders":true,"low_stock":true,"deliveries":true,"supplier_replies":true}'::jsonb;

alter table public.profiles
  add column if not exists personalisation_card_dismissed boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_avatar_url_length;
alter table public.profiles
  add constraint profiles_avatar_url_length
  check (avatar_url is null or char_length(avatar_url) <= 500);

alter table public.profiles
  drop constraint if exists profiles_favourite_apps_limit;
alter table public.profiles
  add constraint profiles_favourite_apps_limit
  check (cardinality(favourite_apps) <= 8);

alter table public.profiles
  drop constraint if exists profiles_accent_check;
alter table public.profiles
  add constraint profiles_accent_check
  check (accent in ('blue', 'teal', 'purple', 'green', 'gold'));

alter table public.profiles
  drop constraint if exists profiles_text_size_check;
alter table public.profiles
  add constraint profiles_text_size_check
  check (text_size in ('normal', 'large'));

alter table public.organizations
  add column if not exists logo_url text;

alter table public.organizations
  add column if not exists business_type text;

alter table public.organizations
  drop constraint if exists organizations_logo_url_length;
alter table public.organizations
  add constraint organizations_logo_url_length
  check (logo_url is null or char_length(logo_url) <= 500);

alter table public.organizations
  drop constraint if exists organizations_business_type_check;
alter table public.organizations
  add constraint organizations_business_type_check
  check (
    business_type is null
    or business_type in (
      'shop', 'restaurant', 'salon', 'farm',
      'pharmacy', 'wholesale', 'services', 'other'
    )
  );

grant update (
  display_name,
  avatar_url,
  favourite_apps,
  voice_preference,
  accent,
  text_size,
  notification_prefs,
  personalisation_card_dismissed
) on public.profiles to authenticated;

grant update (logo_url, business_type) on public.organizations to authenticated;

-- Owners and admins may update branding columns. A trigger below keeps
-- non-creators from changing any other organisation fields.
drop policy if exists organizations_update_owner_admin_branding on public.organizations;
create policy organizations_update_owner_admin_branding
on public.organizations
for update
to authenticated
using (
  exists (
    select 1 from public.organization_members as om
    where om.organization_id = organizations.id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin')
  )
)
with check (
  exists (
    select 1 from public.organization_members as om
    where om.organization_id = organizations.id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin')
  )
);

create or replace function private.guard_organization_branding_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not distinct from old.created_by then
    return new;
  end if;

  if new.id is distinct from old.id
    or new.name is distinct from old.name
    or new.slug is distinct from old.slug
    or new.country_code is distinct from old.country_code
    or new.default_currency is distinct from old.default_currency
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
    or new.is_archived is distinct from old.is_archived
    or new.default_locale is distinct from old.default_locale
    or new.buyer_confirm_days is distinct from old.buyer_confirm_days
    or new.pickup_landmark is distinct from old.pickup_landmark
    or new.pickup_latitude is distinct from old.pickup_latitude
    or new.pickup_longitude is distinct from old.pickup_longitude
  then
    raise exception 'Only the business creator can change those shop details';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_organization_branding_update() from public, anon, authenticated;

drop trigger if exists organizations_guard_branding_update on public.organizations;
create trigger organizations_guard_branding_update
  before update on public.organizations
  for each row execute function private.guard_organization_branding_update();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']),
  ('shop-logos', 'shop-logos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Public read avatars" on storage.objects;
create policy "Public read avatars"
on storage.objects
for select
to public
using (bucket_id = 'avatars');

drop policy if exists "Users upload own avatar" on storage.objects;
create policy "Users upload own avatar"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users replace own avatar" on storage.objects;
create policy "Users replace own avatar"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users delete own avatar" on storage.objects;
create policy "Users delete own avatar"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Public read shop logos" on storage.objects;
create policy "Public read shop logos"
on storage.objects
for select
to public
using (bucket_id = 'shop-logos');

drop policy if exists "Owners and admins upload shop logos" on storage.objects;
create policy "Owners and admins upload shop logos"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] is not null
  and exists (
    select 1 from public.organization_members as m
    where m.organization_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

drop policy if exists "Owners and admins replace shop logos" on storage.objects;
create policy "Owners and admins replace shop logos"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'shop-logos'
  and exists (
    select 1 from public.organization_members as m
    where m.organization_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
)
with check (
  bucket_id = 'shop-logos'
  and exists (
    select 1 from public.organization_members as m
    where m.organization_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

drop policy if exists "Owners and admins delete shop logos" on storage.objects;
create policy "Owners and admins delete shop logos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'shop-logos'
  and exists (
    select 1 from public.organization_members as m
    where m.organization_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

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
  v_shop_logo_url text;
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

  select name, coalesce(default_locale, 'en'), logo_url
    into v_org_name, v_shop_locale, v_shop_logo_url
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
    'shop_locale', v_shop_locale,
    'shop_logo_url', v_shop_logo_url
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
    'shop_locale', coalesce(v_org.default_locale, 'en'),
    'shop_logo_url', v_org.logo_url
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
  v_shop_logo_url text;
  v_order_number text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_job from public.delivery_jobs where public_token = p_token;
  if not found or v_job.status = 'cancelled' then
    return null;
  end if;

  select name, coalesce(default_locale, 'en'), logo_url
    into v_org_name, v_shop_locale, v_shop_logo_url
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
    'shop_locale', v_shop_locale,
    'shop_logo_url', v_shop_logo_url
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
  v_shop_logo_url text;
  v_supplier_name text;
begin
  if not private.xiav_token_ok(p_token) then
    return null;
  end if;

  select * into v_po from public.purchase_orders where public_token = p_token;
  if not found or v_po.status in ('drafted', 'waiting_ok', 'cancelled') then
    return null;
  end if;

  select name, coalesce(default_locale, 'en'), logo_url
    into v_org_name, v_shop_locale, v_shop_logo_url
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
    'shop_locale', v_shop_locale,
    'shop_logo_url', v_shop_logo_url
  );
end;
$function$;
