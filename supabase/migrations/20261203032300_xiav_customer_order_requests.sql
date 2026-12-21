-- Persist customer requests from published XiAV storefronts.
-- Public visitors can submit only through the narrowly-scoped RPC below.
-- Workspace members can read requests; status changes happen through an
-- authenticated, role-checked transactional RPC.

create table public.storefront_order_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  request_key uuid not null,
  request_number text not null unique,
  customer_name text not null
    check (char_length(customer_name) between 2 and 120),
  customer_phone text not null
    check (customer_phone ~ '^[0-9]{8,15}$'),
  customer_note text not null default ''
    check (char_length(customer_note) <= 1000),
  items jsonb not null
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  estimated_total numeric(14,2) not null
    check (estimated_total >= 0),
  currency character(3) not null
    check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'new'
    check (status in ('new', 'converted', 'declined')),
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint storefront_order_requests_idempotency
    unique (organization_id, request_key)
);

create index storefront_order_requests_workspace_status_created
  on public.storefront_order_requests (organization_id, status, created_at desc);
create index storefront_order_requests_workspace_phone_created
  on public.storefront_order_requests (organization_id, customer_phone, created_at desc);

alter table public.storefront_order_requests enable row level security;

revoke all on table public.storefront_order_requests from public, anon, authenticated;
grant select on table public.storefront_order_requests to authenticated;

create policy "storefront_order_requests_members_read"
on public.storefront_order_requests
for select
to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_order_requests.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
  )
);

-- The product UUID is a public catalogue identifier, not private business data.
-- All product names, units and prices used in the request are re-read in SQL.
grant select (id) on table public.products to anon;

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
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_store_name text;
  v_currency char(3);
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  v_note text := btrim(coalesce(p_customer_note, ''));
  v_request_id uuid;
  v_request_number text;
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
  if p_request_key is null then
    raise exception 'A request key is required.' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Enter a name between 2 and 120 characters.' using errcode = '22023';
  end if;
  if char_length(v_phone) < 8 or char_length(v_phone) > 15 then
    raise exception 'Enter a valid phone number with country code.' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'The customer note is too long.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 50 then
    raise exception 'Choose between 1 and 50 products.' using errcode = '22023';
  end if;

  select sf.organization_id, sf.store_name, sf.currency
    into v_organization_id, v_store_name, v_currency
  from public.storefront_settings sf
  where sf.store_slug = lower(btrim(coalesce(p_store_slug, '')))
    and sf.is_published is true;

  if not found then
    raise exception 'This storefront is not available for orders.' using errcode = '22023';
  end if;

  -- A retry with the same key returns the first request rather than duplicating it.
  select r.id, r.request_number
    into v_request_id, v_request_number
  from public.storefront_order_requests r
  where r.organization_id = v_organization_id
    and r.request_key = p_request_key;

  if found then
    return jsonb_build_object(
      'request_id', v_request_id,
      'request_number', v_request_number,
      'status', 'new',
      'created', false
    );
  end if;

  -- Serialise requests from one phone for this store before applying limits.
  perform pg_advisory_xact_lock(
    hashtextextended(v_organization_id::text || ':' || v_phone, 0)
  );

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = v_organization_id
      and r.customer_phone = v_phone
      and r.created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'Too many requests from this phone. Please try again later.' using errcode = 'P0001';
  end if;

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = v_organization_id
      and r.created_at > now() - interval '10 minutes'
  ) >= 60 then
    raise exception 'This store is receiving many requests. Please try again later.' using errcode = 'P0001';
  end if;

  for v_line in
    select value from jsonb_array_elements(p_lines) as entries(value)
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
      and p.organization_id = v_organization_id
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

  v_request_id := gen_random_uuid();
  v_request_number := 'REQ-' || upper(substr(replace(v_request_id::text, '-', ''), 1, 10));

  insert into public.storefront_order_requests (
    id, organization_id, request_key, request_number,
    customer_name, customer_phone, customer_note,
    items, estimated_total, currency
  )
  values (
    v_request_id, v_organization_id, p_request_key, v_request_number,
    v_name, v_phone, v_note, v_items, v_total, v_currency
  )
  on conflict (organization_id, request_key) do nothing
  returning id, request_number into v_request_id, v_request_number;

  if v_request_id is null then
    select r.id, r.request_number
      into v_request_id, v_request_number
    from public.storefront_order_requests r
    where r.organization_id = v_organization_id
      and r.request_key = p_request_key;
  end if;

  return jsonb_build_object(
    'request_id', v_request_id,
    'request_number', v_request_number,
    'status', 'new',
    'created', true
  );
end;
$function$;

revoke all on function public.submit_storefront_order_request(text, uuid, text, text, text, jsonb)
  from public, authenticated, anon;
grant execute on function public.submit_storefront_order_request(text, uuid, text, text, text, jsonb)
  to anon;

create or replace function public.manage_storefront_order_request(
  p_request_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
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

    insert into public.audit_events (
      organization_id, actor_id, event_type, resource_type, resource_id, details
    )
    values (
      v_request.organization_id, v_user_id, 'storefront_order_request_declined',
      'storefront_order_request', v_request.id,
      jsonb_build_object('request_number', v_request.request_number)
    );

    return jsonb_build_object('status', 'declined', 'request_number', v_request.request_number);
  end if;

  if v_request.status = 'converted' then
    select o.order_number into v_order_number
    from public.orders o
    where o.id = v_request.order_id;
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

  -- Reuse the existing workspace customer when the phone already exists.
  select c.id into v_customer_id
  from public.customers c
  where c.organization_id = v_request.organization_id
    and c.phone = v_request.customer_phone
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

  -- create_order recalculates current prices and atomically writes the draft
  -- order and line items. No stock or payment is changed here.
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

  insert into public.audit_events (
    organization_id, actor_id, event_type, resource_type, resource_id, details
  )
  values (
    v_request.organization_id, v_user_id, 'storefront_order_request_accepted',
    'order', v_order_id,
    jsonb_build_object(
      'request_number', v_request.request_number,
      'order_number', v_order_number
    )
  );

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
