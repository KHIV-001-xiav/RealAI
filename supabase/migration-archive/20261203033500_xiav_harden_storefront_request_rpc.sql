-- Harden public storefront request APIs.
-- Public RPCs are SECURITY INVOKER. The one operation that needs privileged
-- validation is performed by a trigger in a non-exposed private schema.
-- Workspace transitions remain constrained by RLS, column grants and a
-- private validation trigger.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- The anon role may submit new requests, but it cannot read or update requests
-- or set their final price/status/order linkage.
revoke insert, update, delete on table public.storefront_order_requests
  from public, anon, authenticated;
grant insert (
  organization_id,
  request_key,
  customer_name,
  customer_phone,
  customer_note,
  items
) on table public.storefront_order_requests to anon;

drop policy if exists storefront_order_requests_public_insert
  on public.storefront_order_requests;
create policy storefront_order_requests_public_insert
on public.storefront_order_requests
for insert
to anon
with check (
  exists (
    select 1
    from public.storefront_settings sf
    where sf.organization_id = storefront_order_requests.organization_id
      and sf.is_published is true
  )
);

create or replace function private.prepare_storefront_order_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_currency char(3);
  v_existing public.storefront_order_requests%rowtype;
  v_line jsonb;
  v_product_id uuid;
  v_quantity numeric;
  v_product_name text;
  v_product_unit text;
  v_unit_price numeric(14,2);
  v_line_total numeric(14,2);
  v_total numeric(14,2) := 0;
  v_items jsonb := '[]'::jsonb;
  v_seen_product_ids uuid[] := array[]::uuid[];
begin
  if new.request_key is null then
    raise exception 'A request key is required.' using errcode = '22023';
  end if;

  -- Keep only data that the business is entitled to see and contact.
  new.customer_name := btrim(coalesce(new.customer_name, ''));
  new.customer_phone := regexp_replace(coalesce(new.customer_phone, ''), '[^0-9]', '', 'g');
  new.customer_note := btrim(coalesce(new.customer_note, ''));

  if char_length(new.customer_name) < 2 or char_length(new.customer_name) > 120 then
    raise exception 'Enter a name between 2 and 120 characters.' using errcode = '22023';
  end if;
  if char_length(new.customer_phone) < 8 or char_length(new.customer_phone) > 15 then
    raise exception 'Enter a valid phone number with country code.' using errcode = '22023';
  end if;
  if char_length(new.customer_note) > 1000 then
    raise exception 'The customer note is too long.' using errcode = '22023';
  end if;
  if new.items is null or jsonb_typeof(new.items) is distinct from 'array'
     or jsonb_array_length(new.items) < 1 or jsonb_array_length(new.items) > 50 then
    raise exception 'Choose between 1 and 50 products.' using errcode = '22023';
  end if;

  select sf.currency into v_currency
  from public.storefront_settings sf
  where sf.organization_id = new.organization_id
    and sf.is_published is true;

  if not found then
    raise exception 'This storefront is not available for orders.' using errcode = '22023';
  end if;

  -- Idempotency check before enforcing rate limits. The same retry key must
  -- continue to work even if the first submission already reached the limit.
  select r.* into v_existing
  from public.storefront_order_requests r
  where r.organization_id = new.organization_id
    and r.request_key = new.request_key;

  if found then
    new.id := v_existing.id;
    new.request_number := v_existing.request_number;
    new.customer_name := v_existing.customer_name;
    new.customer_phone := v_existing.customer_phone;
    new.customer_note := v_existing.customer_note;
    new.items := v_existing.items;
    new.estimated_total := v_existing.estimated_total;
    new.currency := v_existing.currency;
    new.status := v_existing.status;
    new.order_id := v_existing.order_id;
    new.created_at := v_existing.created_at;
    new.updated_at := v_existing.updated_at;
    return new;
  end if;

  -- Serialise each store's inbound requests before checking shared rate limits.
  perform pg_advisory_xact_lock(
    hashtextextended('xiav-storefront:' || new.organization_id::text, 0)
  );

  -- Recheck after acquiring the lock so simultaneous retries remain idempotent.
  select r.* into v_existing
  from public.storefront_order_requests r
  where r.organization_id = new.organization_id
    and r.request_key = new.request_key;

  if found then
    new.id := v_existing.id;
    new.request_number := v_existing.request_number;
    new.customer_name := v_existing.customer_name;
    new.customer_phone := v_existing.customer_phone;
    new.customer_note := v_existing.customer_note;
    new.items := v_existing.items;
    new.estimated_total := v_existing.estimated_total;
    new.currency := v_existing.currency;
    new.status := v_existing.status;
    new.order_id := v_existing.order_id;
    new.created_at := v_existing.created_at;
    new.updated_at := v_existing.updated_at;
    return new;
  end if;

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = new.organization_id
      and r.customer_phone = new.customer_phone
      and r.created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'Too many requests from this phone. Please try again later.' using errcode = 'P0001';
  end if;

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = new.organization_id
      and r.created_at > now() - interval '10 minutes'
  ) >= 60 then
    raise exception 'This store is receiving many requests. Please try again later.' using errcode = 'P0001';
  end if;

  for v_line in
    select value from jsonb_array_elements(new.items) as entries(value)
  loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or jsonb_typeof(v_line -> 'product_id') is distinct from 'string'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number' then
      raise exception 'Each product line needs a valid product and quantity.' using errcode = '22023';
    end if;

    begin
      v_product_id := (v_line ->> 'product_id')::uuid;
      v_quantity := (v_line ->> 'quantity')::numeric;
    exception when others then
      raise exception 'A product or quantity is invalid.' using errcode = '22023';
    end;

    if v_product_id = any(v_seen_product_ids) then
      raise exception 'Each product should appear only once in the request.' using errcode = '22023';
    end if;
    v_seen_product_ids := array_append(v_seen_product_ids, v_product_id);

    if v_quantity <= 0 or v_quantity > 1000000
       or round(v_quantity, 3) <> v_quantity then
      raise exception 'Quantities must be positive and have at most three decimal places.' using errcode = '22023';
    end if;

    select p.name, p.unit, p.selling_price
      into v_product_name, v_product_unit, v_unit_price
    from public.products p
    where p.id = v_product_id
      and p.organization_id = new.organization_id
      and p.is_active is true;

    if not found then
      raise exception 'A selected product is no longer available.' using errcode = '22023';
    end if;

    v_line_total := round(v_quantity * v_unit_price, 2);
    v_total := round(v_total + v_line_total, 2);
    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'product_name', v_product_name,
        'unit', v_product_unit,
        'quantity', v_quantity,
        'unit_price', v_unit_price,
        'line_total', v_line_total
      )
    );
  end loop;

  new.id := coalesce(new.id, gen_random_uuid());
  new.request_number := 'REQ-' || upper(substr(replace(new.request_key::text, '-', ''), 1, 10));
  new.items := v_items;
  new.estimated_total := v_total;
  new.currency := v_currency;
  new.status := 'new';
  new.order_id := null;
  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();

  return new;
end;
$function$;

revoke all on function private.prepare_storefront_order_request()
  from public, anon, authenticated;

drop trigger if exists storefront_order_requests_prepare_insert
  on public.storefront_order_requests;
create trigger storefront_order_requests_prepare_insert
before insert on public.storefront_order_requests
for each row
execute function private.prepare_storefront_order_request();

-- Anon may execute the RPC, but it is no longer privileged. It can only insert
-- through the RLS policy above; the private trigger validates and prices lines.
create or replace function public.submit_storefront_order_request(
  p_store_slug text,
  p_request_key uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_note text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_organization_id uuid;
begin
  if p_request_key is null then
    raise exception 'A request key is required.' using errcode = '22023';
  end if;

  select sf.organization_id into v_organization_id
  from public.storefront_settings sf
  where sf.store_slug = lower(btrim(coalesce(p_store_slug, '')))
    and sf.is_published is true;

  if not found then
    raise exception 'This storefront is not available for orders.' using errcode = '22023';
  end if;

  insert into public.storefront_order_requests (
    organization_id, request_key, customer_name, customer_phone, customer_note, items
  )
  values (
    v_organization_id, p_request_key, p_customer_name, p_customer_phone,
    coalesce(p_customer_note, ''), p_lines
  )
  on conflict (organization_id, request_key) do nothing;

  return jsonb_build_object(
    'request_number',
    'REQ-' || upper(substr(replace(p_request_key::text, '-', ''), 1, 10)),
    'status',
    'new'
  );
end;
$function$;

revoke all on function public.submit_storefront_order_request(text, uuid, text, text, text, jsonb)
  from public, authenticated, anon;
grant execute on function public.submit_storefront_order_request(text, uuid, text, text, text, jsonb)
  to anon;

-- The business may update only status/order linkage/time, and only while the
-- request is new. The private trigger validates the target order relationship.
grant update (status, order_id, updated_at)
on table public.storefront_order_requests to authenticated;

drop policy if exists storefront_order_requests_members_update
  on public.storefront_order_requests;
create policy storefront_order_requests_members_update
on public.storefront_order_requests
for update
to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_order_requests.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
  )
)
with check (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_order_requests.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
  )
);

create or replace function private.guard_storefront_order_request_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.request_key is distinct from old.request_key
     or new.request_number is distinct from old.request_number
     or new.customer_name is distinct from old.customer_name
     or new.customer_phone is distinct from old.customer_phone
     or new.customer_note is distinct from old.customer_note
     or new.items is distinct from old.items
     or new.estimated_total is distinct from old.estimated_total
     or new.currency is distinct from old.currency
     or new.created_at is distinct from old.created_at then
    raise exception 'Customer request details are immutable.' using errcode = '42501';
  end if;

  if old.status <> 'new' then
    raise exception 'Only a new customer request can be changed.' using errcode = '22023';
  end if;

  if new.status = 'declined' and new.order_id is null then
    null;
  elsif new.status = 'converted' and new.order_id is not null and exists (
    select 1
    from public.orders o
    where o.id = new.order_id
      and o.organization_id = new.organization_id
      and o.request_key = new.id
  ) then
    null;
  else
    raise exception 'The requested status transition is not valid.' using errcode = '22023';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.guard_storefront_order_request_update()
  from public, anon, authenticated;

drop trigger if exists storefront_order_requests_guard_update
  on public.storefront_order_requests;
create trigger storefront_order_requests_guard_update
before update on public.storefront_order_requests
for each row
execute function private.guard_storefront_order_request_update();

-- Business-side management now runs with the caller's authenticated privileges.
-- Its own membership check, table RLS and create_order's validation all execute
-- as the signed-in user.
create or replace function public.manage_storefront_order_request(
  p_request_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_request public.storefront_order_requests%rowtype;
  v_role text;
  v_customer_id uuid;
  v_order_result jsonb;
  v_order_id uuid;
  v_order_number text;
  v_lines jsonb;
  v_order_notes text;
begin
  if v_user_id is null then
    raise exception 'Sign in to manage customer requests.' using errcode = '28000';
  end if;
  if p_request_id is null or p_action is null or p_action not in ('accept', 'decline') then
    raise exception 'Choose a valid customer request action.' using errcode = '22023';
  end if;

  select r.* into v_request
  from public.storefront_order_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'That customer request could not be found.' using errcode = 'P0002';
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_request.organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to manage this customer request.' using errcode = '42501';
  end if;

  if p_action = 'decline' then
    if v_request.status = 'declined' then
      return jsonb_build_object('status', 'declined', 'request_number', v_request.request_number);
    end if;
    if v_request.status <> 'new' then
      raise exception 'A converted order request cannot be declined.' using errcode = '22023';
    end if;

    update public.storefront_order_requests
      set status = 'declined', updated_at = now()
    where id = v_request.id;

    return jsonb_build_object('status', 'declined', 'request_number', v_request.request_number);
  end if;

  if v_request.status = 'converted' then
    select o.order_number into v_order_number
    from public.orders o
    where o.id = v_request.order_id
      and o.organization_id = v_request.organization_id;
    return jsonb_build_object(
      'status', 'converted',
      'request_number', v_request.request_number,
      'order_id', v_request.order_id,
      'order_number', v_order_number,
      'created', false
    );
  end if;
  if v_request.status <> 'new' then
    raise exception 'This request was already declined.' using errcode = '22023';
  end if;

  -- Reuse the same customer record for repeat buyers where the phone matches.
  select c.id into v_customer_id
  from public.customers c
  where c.organization_id = v_request.organization_id
    and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_request.customer_phone
    and c.is_active is true
  order by c.created_at desc
  limit 1;

  if v_customer_id is null then
    insert into public.customers (
      organization_id, name, phone, is_active
    )
    values (
      v_request.organization_id, v_request.customer_name,
      v_request.customer_phone, true
    )
    returning id into v_customer_id;
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'product_id', line.value ->> 'product_id',
      'quantity', line.value -> 'quantity'
    )),
    '[]'::jsonb
  )
  into v_lines
  from jsonb_array_elements(v_request.items) as line(value);

  v_order_notes :=
    'Customer storefront request ' || v_request.request_number ||
    '. Customer phone: ' || v_request.customer_phone ||
    case when v_request.customer_note <> '' then '. Customer note: ' || v_request.customer_note else '' end;

  -- Recalculate prices and atomically create order and line items. No stock or
  -- payment is changed by the existing create_order function.
  v_order_result := public.create_order(
    v_request.organization_id,
    v_request.id,
    v_customer_id,
    v_lines,
    v_order_notes
  );

  v_order_id := (v_order_result ->> 'order_id')::uuid;
  v_order_number := v_order_result ->> 'order_number';

  update public.storefront_order_requests
    set status = 'converted', order_id = v_order_id, updated_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'status', 'converted',
    'request_number', v_request.request_number,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'created', coalesce((v_order_result ->> 'created')::boolean, false)
  );
end;
$function$;

revoke all on function public.manage_storefront_order_request(uuid, text)
  from public, anon, authenticated;
grant execute on function public.manage_storefront_order_request(uuid, text)
  to authenticated;
