-- Atomic draft-order creation for XiAV.
-- This is additive: it adds an idempotency key and one SECURITY INVOKER RPC.
-- Drafts do not decrement stock; inventory is changed only by a later approval/confirmation workflow.

alter table public.orders
  add column if not exists request_key uuid;

create unique index if not exists orders_org_request_key_uidx
  on public.orders (organization_id, request_key)
  where request_key is not null;

create or replace function public.create_order(
  p_organization_id uuid,
  p_request_key uuid,
  p_customer_id uuid,
  p_lines jsonb,
  p_notes text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_currency char(3);
  v_order_id uuid;
  v_order_number text;
  v_total_amount numeric(14,2) := 0;
  v_item_count integer := 0;
  v_line jsonb;
  v_product_id uuid;
  v_quantity numeric;
  v_product_name text;
  v_unit_price numeric(14,2);
  v_prepared_lines jsonb := '[]'::jsonb;
  v_prepared_line jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to create an order.'
      using errcode = '28000';
  end if;

  if p_organization_id is null or p_request_key is null then
    raise exception 'The workspace and request key are required.'
      using errcode = '22023';
  end if;

  if p_notes is not null and char_length(p_notes) > 4000 then
    raise exception 'Order notes are too long.'
      using errcode = '22023';
  end if;

  select om.role, org.default_currency
    into v_role, v_currency
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = p_organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to create orders in this workspace.'
      using errcode = '42501';
  end if;

  if p_lines is null
     or jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) < 1
     or jsonb_array_length(p_lines) > 50 then
    raise exception 'An order must contain between 1 and 50 product lines.'
      using errcode = '22023';
  end if;

  if p_customer_id is not null and not exists (
    select 1
    from public.customers as c
    where c.id = p_customer_id
      and c.organization_id = p_organization_id
      and c.is_active = true
  ) then
    raise exception 'Choose an active customer from this workspace.'
      using errcode = '22023';
  end if;

  -- Resolve product identity and prices on the server. Client-supplied prices
  -- are deliberately ignored so browser edits cannot alter the catalogue price.
  for v_line in
    select value from jsonb_array_elements(p_lines) as entries(value)
  loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or jsonb_typeof(v_line -> 'product_id') is distinct from 'string'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number' then
      raise exception 'Each order line needs a product and numeric quantity.'
        using errcode = '22023';
    end if;

    begin
      v_product_id := (v_line ->> 'product_id')::uuid;
      v_quantity := (v_line ->> 'quantity')::numeric;
    exception when others then
      raise exception 'Each order line needs a valid product and quantity.'
        using errcode = '22023';
    end;

    if v_quantity <= 0
       or v_quantity > 1000000000
       or round(v_quantity, 3) <> v_quantity then
      raise exception 'Quantities must be positive and have no more than three decimal places.'
        using errcode = '22023';
    end if;

    select p.name, p.selling_price
      into v_product_name, v_unit_price
    from public.products as p
    where p.id = v_product_id
      and p.organization_id = p_organization_id
      and p.is_active = true;

    if not found then
      raise exception 'One of the selected products is not active in this workspace.'
        using errcode = '22023';
    end if;

    v_total_amount := v_total_amount + round(v_quantity * v_unit_price, 2);
    v_prepared_lines := v_prepared_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'product_name_snapshot', v_product_name,
        'quantity', v_quantity,
        'unit_price', v_unit_price
      )
    );
    v_item_count := v_item_count + 1;
  end loop;

  -- The unique request key protects against accidental duplicate submissions.
  v_order_id := gen_random_uuid();
  v_order_number := 'ORD-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 10));

  insert into public.orders (
    id, organization_id, order_number, customer_id, status,
    payment_status, currency, total_amount, notes, request_key
  )
  values (
    v_order_id, p_organization_id, v_order_number, p_customer_id, 'draft',
    'unpaid', v_currency, v_total_amount, nullif(btrim(p_notes), ''), p_request_key
  )
  on conflict (organization_id, request_key) where request_key is not null
  do nothing
  returning id, order_number into v_order_id, v_order_number;

  if v_order_id is null then
    select o.id, o.order_number, o.total_amount
      into v_order_id, v_order_number, v_total_amount
    from public.orders as o
    where o.organization_id = p_organization_id
      and o.request_key = p_request_key;

    if not found then
      raise exception 'The order could not be created. Please try again.'
        using errcode = 'P0001';
    end if;

    return jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'status', 'draft',
      'total_amount', v_total_amount,
      'currency', v_currency,
      'item_count', null,
      'created', false
    );
  end if;

  for v_prepared_line in
    select value from jsonb_array_elements(v_prepared_lines) as prepared(value)
  loop
    insert into public.order_items (
      organization_id, order_id, product_id, product_name_snapshot,
      quantity, unit_price
    )
    values (
      p_organization_id,
      v_order_id,
      (v_prepared_line ->> 'product_id')::uuid,
      v_prepared_line ->> 'product_name_snapshot',
      (v_prepared_line ->> 'quantity')::numeric,
      (v_prepared_line ->> 'unit_price')::numeric
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'status', 'draft',
    'total_amount', v_total_amount,
    'currency', v_currency,
    'item_count', v_item_count,
    'created', true
  );
end;
$function$;

revoke all on function public.create_order(uuid, uuid, uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.create_order(uuid, uuid, uuid, jsonb, text)
  to authenticated;
grant insert (request_key) on public.orders to authenticated;
