-- XiAV business core schema draft.
-- Review before applying to a dedicated development Supabase project.
-- This file is committed as a schema draft; it has NOT been run against a database.

create extension if not exists pgcrypto;

-- Keep policy helper functions outside the exposed public API schema.
create schema if not exists private;

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  owner_id uuid not null references auth.users(id) on delete restrict,
  base_currency char(3) not null default 'UGX',
  country_code char(2),
  timezone text not null default 'Africa/Kampala',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organisation_members (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'manager', 'staff', 'viewer')),
  status text not null default 'invited' check (status in ('active', 'invited', 'suspended')),
  created_at timestamptz not null default now(),
  unique (organisation_id, user_id),
  unique (id, organisation_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organisation_id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  sku text,
  name text not null check (length(trim(name)) between 1 and 180),
  description text,
  unit text not null default 'unit',
  selling_price_minor bigint check (selling_price_minor is null or selling_price_minor >= 0),
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organisation_id)
);

create unique index products_org_sku_unique
  on public.products (organisation_id, lower(sku))
  where sku is not null;

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  product_id uuid not null,
  movement_type text not null check (
    movement_type in ('opening', 'purchase', 'sale', 'return', 'correction', 'transfer_in', 'transfer_out')
  ),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  reference text,
  note text,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint stock_movements_product_org_fk
    foreign key (product_id, organisation_id)
    references public.products (id, organisation_id) on delete restrict,
  constraint stock_movement_sign_matches_type check (
    (
      movement_type in ('opening', 'purchase', 'return', 'transfer_in')
      and quantity_delta > 0
    )
    or (
      movement_type in ('sale', 'transfer_out')
      and quantity_delta < 0
    )
    or movement_type = 'correction'
  )
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  customer_id uuid not null,
  order_number text not null,
  status text not null default 'draft' check (
    status in ('draft', 'pending', 'confirmed', 'processing', 'ready', 'dispatched', 'delivered', 'cancelled')
  ),
  currency char(3) not null default 'UGX',
  total_minor bigint not null default 0 check (total_minor >= 0),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, order_number),
  unique (id, organisation_id),
  constraint orders_customer_org_fk
    foreign key (customer_id, organisation_id)
    references public.customers (id, organisation_id) on delete restrict
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  order_id uuid not null,
  product_id uuid not null,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  created_at timestamptz not null default now(),
  constraint order_items_line_total_matches_quantity
    check (line_total_minor::numeric = round(quantity * unit_price_minor, 0)),
  constraint order_items_order_org_fk
    foreign key (order_id, organisation_id)
    references public.orders (id, organisation_id) on delete cascade,
  constraint order_items_product_org_fk
    foreign key (product_id, organisation_id)
    references public.products (id, organisation_id) on delete restrict
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  entity_type text,
  entity_id uuid,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index organisation_members_user_idx on public.organisation_members (user_id, status);
create index customers_org_name_idx on public.customers (organisation_id, name);
create index products_org_name_idx on public.products (organisation_id, name);
create index stock_movements_org_product_created_idx
  on public.stock_movements (organisation_id, product_id, created_at desc);
create index orders_org_status_created_idx
  on public.orders (organisation_id, status, created_at desc);
create index order_items_org_order_idx on public.order_items (organisation_id, order_id);
create index audit_events_org_created_idx on public.audit_events (organisation_id, created_at desc);
-- Supports the owner/admin order activity timeline without scanning unrelated events.
create index audit_events_order_timeline_idx
  on public.audit_events (organisation_id, entity_id, created_at desc)
  where entity_type = 'order';

-- Ledger-derived stock balances. SECURITY INVOKER makes the querying role's
-- base-table grants and Row Level Security policies apply to this view.
create or replace view public.product_stock_balances
with (security_invoker = true)
as
select
  product.id as product_id,
  product.organisation_id,
  coalesce(sum(movement.quantity_delta), 0::numeric) as quantity_on_hand
from public.products as product
left join public.stock_movements as movement
  on movement.product_id = product.id
 and movement.organisation_id = product.organisation_id
group by product.id, product.organisation_id;

comment on view public.product_stock_balances is
  'Ledger-derived stock balances; security_invoker preserves the underlying organisation RLS policies.';


-- These narrowly-scoped helpers are SECURITY DEFINER only to avoid recursive
-- RLS checks when a policy consults organisation_members. They live in a
-- non-exposed schema, have an empty search_path, qualify every table, and
-- explicitly reject unauthenticated calls. They do not return business data.
create or replace function private.is_org_member(target_organisation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and exists (
       select 1
       from public.organisation_members as membership
       where membership.organisation_id = target_organisation_id
         and membership.user_id = (select auth.uid())
         and membership.status = 'active'
     );
$$;

create or replace function private.has_org_role(
  target_organisation_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and exists (
       select 1
       from public.organisation_members as membership
       where membership.organisation_id = target_organisation_id
         and membership.user_id = (select auth.uid())
         and membership.status = 'active'
         and membership.role = any (allowed_roles)
     );
$$;

revoke all on schema private from public, anon;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.has_org_role(uuid, text[]) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_org_role(uuid, text[]) to authenticated;

alter table public.organisations enable row level security;
alter table public.organisation_members enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.audit_events enable row level security;

create policy "members can read their organisation"
on public.organisations for select to authenticated
using (owner_id = (select auth.uid()) or private.is_org_member(id));

create policy "a signed-in user can create an organisation they own"
on public.organisations for insert to authenticated
with check (owner_id = (select auth.uid()));

create policy "organisation admins can read memberships"
on public.organisation_members for select to authenticated
using (user_id = (select auth.uid()) or private.is_org_member(organisation_id));

-- The owner creates their own first active owner membership. Admins may add
-- invited non-owner memberships. Role changes and suspension are deliberately
-- withheld from direct client access until a controlled server-side flow exists.
create policy "owner creates first membership and admins invite members"
on public.organisation_members for insert to authenticated
with check (
  (
    user_id = (select auth.uid())
    and role = 'owner'
    and status = 'active'
    and exists (
      select 1
      from public.organisations as organisation
      where organisation.id = organisation_id
        and organisation.owner_id = (select auth.uid())
    )
  )
  or (
    role <> 'owner'
    and status = 'invited'
    and private.has_org_role(organisation_id, array['owner', 'admin'])
  )
);

create policy "members can read customers"
on public.customers for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can create customers"
on public.customers for insert to authenticated
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "staff can update customers"
on public.customers for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "members can read products"
on public.products for select to authenticated
using (private.is_org_member(organisation_id));

create policy "managers can create products"
on public.products for insert to authenticated
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager']));

create policy "managers can update products"
on public.products for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager']));

create policy "members can read stock movements"
on public.stock_movements for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can record stock movements"
on public.stock_movements for insert to authenticated
with check (
  private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff'])
  and actor_id = (select auth.uid())
);

create policy "members can read orders"
on public.orders for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can create orders"
on public.orders for insert to authenticated
with check (
  private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff'])
  and created_by = (select auth.uid())
  and status = 'draft'
  and exists (
    select 1
    from public.organisations as organisation
    where organisation.id = orders.organisation_id
      and organisation.base_currency = orders.currency
  )
);

create policy "staff can update orders"
on public.orders for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "members can read order items"
on public.order_items for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can add verified-price lines to draft orders"
on public.order_items for insert to authenticated
with check (
  private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff'])
  and exists (
    select 1
    from public.orders as order_row
    where order_row.id = order_items.order_id
      and order_row.organisation_id = order_items.organisation_id
      and order_row.status = 'draft'
      and order_row.created_by = (select auth.uid())
  )
  and exists (
    select 1
    from public.products as product
    where product.id = order_items.product_id
      and product.organisation_id = order_items.organisation_id
      and product.is_active = true
      and product.name = order_items.description
      and product.selling_price_minor = order_items.unit_price_minor
  )
);

create policy "staff can update order items"
on public.order_items for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "admins can read audit events"
on public.audit_events for select to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin']));

-- Audit events are intentionally not writable through the client Data API.
-- Trusted database triggers append order events after validating the actor.

-- Reset table ACLs so only the explicit grants below remain for API roles.
revoke all on table
  public.organisations,
  public.organisation_members,
  public.customers,
  public.products,
  public.stock_movements,
  public.orders,
  public.order_items,
  public.audit_events
from anon, authenticated, PUBLIC;

-- Explicit grants: RLS controls rows; column grants reduce accidental changes
-- to tenant IDs, ownership, actors, and creation timestamps.
grant select, insert on public.organisations to authenticated;
grant update (name, base_currency, country_code, timezone, updated_at)
  on public.organisations to authenticated;

grant select, insert on public.organisation_members to authenticated;

grant select, insert on public.customers to authenticated;
grant update (name, phone, email, notes, updated_at)
  on public.customers to authenticated;

grant select, insert on public.products to authenticated;
grant update (sku, name, description, unit, selling_price_minor, reorder_level, is_active, updated_at)
  on public.products to authenticated;

grant select, insert on public.stock_movements to authenticated;
revoke all on public.product_stock_balances from anon, authenticated, public;
grant select on public.product_stock_balances to authenticated;

grant select, insert on public.orders to authenticated;
-- Only the status field can be changed. The database trigger below enforces
-- legal transitions, manager-only cancellation, timestamps, and status auditing.
grant update (status) on public.orders to authenticated;

grant select, insert on public.order_items to authenticated;
-- Order-line edits remain disabled until a controlled workflow is added.

grant select on public.audit_events to authenticated;


-- Provision an organisation and its first active owner membership atomically.
-- SECURITY INVOKER keeps the normal table grants and RLS policies in force.
create or replace function public.create_organisation_with_owner(
  p_name text,
  p_currency text default 'UGX',
  p_country_code text default 'UG',
  p_timezone text default 'Africa/Kampala'
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  created_organisation_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required to create a workspace.'
      using errcode = '42501';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then
    raise exception 'Workspace name must contain between 2 and 120 characters.'
      using errcode = '22023';
  end if;

  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a three-letter uppercase code.'
      using errcode = '22023';
  end if;

  if p_country_code is null or p_country_code !~ '^[A-Z]{2}$' then
    raise exception 'Country must be a two-letter uppercase code.'
      using errcode = '22023';
  end if;

  if p_timezone is null or not exists (
    select 1 from pg_catalog.pg_timezone_names as zones
    where zones.name = p_timezone
  ) then
    raise exception 'A recognised timezone is required.'
      using errcode = '22023';
  end if;

  insert into public.organisations (name, owner_id, base_currency, country_code, timezone)
  values (btrim(p_name), (select auth.uid()), p_currency, p_country_code, p_timezone)
  returning id into created_organisation_id;

  insert into public.organisation_members (organisation_id, user_id, role, status)
  values (created_organisation_id, (select auth.uid()), 'owner', 'active');

  return created_organisation_id;
end;
$$;

revoke all on function public.create_organisation_with_owner(text, text, text, text)
  from public, anon;
grant execute on function public.create_organisation_with_owner(text, text, text, text)
  to authenticated;


-- Create a complete draft order and its line items in one PostgreSQL transaction.
-- SECURITY INVOKER keeps the caller's table grants and RLS policies in force.
create or replace function public.create_order_with_items(
  p_customer_id uuid,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  current_organisation_id uuid;
  current_currency text;
  current_customer_id uuid;
  new_order_id uuid := gen_random_uuid();
  new_order_number text;
  item jsonb;
  product_id_value uuid;
  product_name text;
  unit_price_value bigint;
  quantity_value numeric;
  line_total_value numeric;
  order_total_value numeric := 0;
  item_count integer;
  line_items_to_insert jsonb := '[]'::jsonb;
begin
  if current_user_id is null then
    raise exception 'Authentication is required to create an order.'
      using errcode = '42501';
  end if;

  select membership.organisation_id, organisation.base_currency
    into current_organisation_id, current_currency
  from public.organisation_members as membership
  join public.organisations as organisation
    on organisation.id = membership.organisation_id
  where membership.user_id = current_user_id
    and membership.status = 'active'
  order by membership.created_at asc
  limit 1;

  if current_organisation_id is null then
    raise exception 'An active business workspace is required to create an order.'
      using errcode = '42501';
  end if;

  if not private.has_org_role(
    current_organisation_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'Your workspace role cannot create orders.'
      using errcode = '42501';
  end if;

  if p_customer_id is null then
    raise exception 'Choose a customer for this order.'
      using errcode = '22023';
  end if;

  select customer.id
    into current_customer_id
  from public.customers as customer
  where customer.id = p_customer_id
    and customer.organisation_id = current_organisation_id;

  if current_customer_id is null then
    raise exception 'The selected customer is not available in this workspace.'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be supplied as a JSON array.'
      using errcode = '22023';
  end if;

  item_count := jsonb_array_length(p_items);
  if item_count < 1 or item_count > 50 then
    raise exception 'An order must contain between 1 and 50 lines.'
      using errcode = '22023';
  end if;

  new_order_number :=
    'ORD-' ||
    to_char(timezone('UTC', now()), 'YYYYMMDD') ||
    '-' ||
    upper(substr(replace(new_order_id::text, '-', ''), 1, 8));

  -- Validate every line and snapshot its price before inserting any order row.
  for item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item -> 'product_id') <> 'string'
       or jsonb_typeof(item -> 'quantity') <> 'number' then
      raise exception 'Each order line must contain a product_id and numeric quantity.'
        using errcode = '22023';
    end if;

    begin
      product_id_value := (item ->> 'product_id')::uuid;
      quantity_value := (item ->> 'quantity')::numeric;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'An order line contains an invalid product or quantity.'
          using errcode = '22023';
    end;

    if quantity_value <= 0
       or quantity_value > 99999999999.999
       or quantity_value <> round(quantity_value, 3) then
      raise exception 'Order quantities must be positive and have no more than 3 decimal places.'
        using errcode = '22023';
    end if;

    select product.name, product.selling_price_minor
      into product_name, unit_price_value
    from public.products as product
    where product.id = product_id_value
      and product.organisation_id = current_organisation_id
      and product.is_active = true;

    if not found then
      raise exception 'An order product is not active or does not belong to this workspace.'
        using errcode = '22023';
    end if;

    if unit_price_value is null then
      raise exception 'Set a selling price for every product before adding it to an order.'
        using errcode = '22023';
    end if;

    line_total_value := round(quantity_value * unit_price_value, 0);
    if line_total_value < 0 or line_total_value > 9223372036854775807 then
      raise exception 'An order line total is outside the supported range.'
        using errcode = '22003';
    end if;

    order_total_value := order_total_value + line_total_value;
    if order_total_value > 9223372036854775807 then
      raise exception 'The order total is outside the supported range.'
        using errcode = '22003';
    end if;

    line_items_to_insert := line_items_to_insert || jsonb_build_array(
      jsonb_build_object(
        'product_id', product_id_value,
        'description', product_name,
        'quantity', quantity_value,
        'unit_price_minor', unit_price_value,
        'line_total_minor', line_total_value::bigint
      )
    );
  end loop;

  insert into public.orders (
    id, organisation_id, customer_id, order_number, status,
    currency, total_minor, created_by
  )
  values (
    new_order_id, current_organisation_id, current_customer_id,
    new_order_number, 'draft', current_currency,
    order_total_value::bigint, current_user_id
  );

  -- Use the validated snapshots so line totals match the order header exactly.
  for item in select value from jsonb_array_elements(line_items_to_insert)
  loop
    insert into public.order_items (
      organisation_id, order_id, product_id, description,
      quantity, unit_price_minor, line_total_minor
    )
    values (
      current_organisation_id,
      new_order_id,
      (item ->> 'product_id')::uuid,
      item ->> 'description',
      (item ->> 'quantity')::numeric,
      (item ->> 'unit_price_minor')::bigint,
      (item ->> 'line_total_minor')::bigint
    );
  end loop;

  -- The deferred order-created trigger records the audit event only after
  -- all order lines have been inserted and the transaction is ready to commit.
  return new_order_id;
end;
$$;

revoke all on function public.create_order_with_items(uuid, jsonb)
  from public, anon;
grant execute on function public.create_order_with_items(uuid, jsonb)
  to authenticated;


-- The order-created event is written by a private trigger, not the client API.
-- It runs after the transaction has inserted all order lines.
create or replace function private.log_order_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  actor_id_value uuid := (select auth.uid());
  item_count integer;
begin
  if actor_id_value is null or new.created_by is distinct from actor_id_value then
    raise exception 'A signed-in order creator is required for the audit record.'
      using errcode = '42501';
  end if;

  if new.status <> 'draft'
     or not private.has_org_role(
       new.organisation_id,
       array['owner', 'admin', 'manager', 'staff']
     ) then
    raise exception 'The order creator is not authorised in this workspace.'
      using errcode = '42501';
  end if;

  select count(*)
    into item_count
  from public.order_items as order_item
  where order_item.organisation_id = new.organisation_id
    and order_item.order_id = new.id;

  if item_count < 1 then
    raise exception 'An order must contain at least one line before it can be committed.'
      using errcode = '23514';
  end if;

  insert into public.audit_events (
    organisation_id, actor_id, event_type, entity_type, entity_id, event_data
  )
  values (
    new.organisation_id,
    actor_id_value,
    'order.created',
    'order',
    new.id,
    jsonb_build_object(
      'order_number', new.order_number,
      'currency', new.currency,
      'total_minor', new.total_minor,
      'line_count', item_count
    )
  );

  return null;
end;
$;

revoke all on function private.log_order_created()
  from public, anon, authenticated;

create constraint trigger orders_log_creation
after insert on public.orders
deferrable initially deferred
for each row execute function private.log_order_created();


-- Enforce that every inserted order has at least one line and its header total
-- equals the sum of its line totals. Deferred checks allow the header and lines
-- to be inserted in one transaction by the order RPC.
create or replace function private.assert_order_total_matches_items()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_order_id uuid;
  target_organisation_id uuid;
  header_total bigint;
  lines_total numeric;
  line_count integer;
begin
  if tg_table_name = 'orders' then
    target_order_id := new.id;
    target_organisation_id := new.organisation_id;
  else
    target_order_id := new.order_id;
    target_organisation_id := new.organisation_id;
  end if;

  select order_row.total_minor
    into header_total
  from public.orders as order_row
  where order_row.id = target_order_id
    and order_row.organisation_id = target_organisation_id;

  if not found then
    raise exception 'An order line must belong to an existing workspace order.'
      using errcode = '23503';
  end if;

  select count(*), coalesce(sum(line.line_total_minor), 0)
    into line_count, lines_total
  from public.order_items as line
  where line.order_id = target_order_id
    and line.organisation_id = target_organisation_id;

  if line_count < 1 or lines_total <> header_total then
    raise exception 'An order must have at least one line and its total must match the sum of its line totals.'
      using errcode = '23514';
  end if;

  return null;
end;
$$;

revoke all on function private.assert_order_total_matches_items()
  from public, anon, authenticated;

create constraint trigger orders_require_matching_lines
after insert on public.orders
deferrable initially deferred
for each row execute function private.assert_order_total_matches_items();

create constraint trigger order_items_keep_header_total
after insert on public.order_items
deferrable initially deferred
for each row execute function private.assert_order_total_matches_items();


-- Enforce the order lifecycle in the database, regardless of whether a caller
-- uses the XiAV UI or calls the Data API directly. This is SECURITY INVOKER:
-- the caller's RLS policies and audit_events insert grants still apply.
create or replace function private.guard_order_status_transition()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor_id_value uuid := (select auth.uid());
  can_manage boolean;
  transition_allowed boolean;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if actor_id_value is null then
    raise exception 'Authentication is required to change an order status.'
      using errcode = '42501';
  end if;

  if not private.has_org_role(
    new.organisation_id,
    array['owner', 'admin', 'manager', 'staff']
  ) then
    raise exception 'Your workspace role cannot change order statuses.'
      using errcode = '42501';
  end if;

  can_manage := private.has_org_role(
    new.organisation_id,
    array['owner', 'admin', 'manager']
  );

  if new.status = 'cancelled' and not can_manage then
    raise exception 'Only an owner, admin, or manager can cancel an order.'
      using errcode = '42501';
  end if;

  transition_allowed := (
    (old.status = 'draft' and new.status in ('pending', 'cancelled'))
    or (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
    or (old.status = 'confirmed' and new.status in ('processing', 'cancelled'))
    or (old.status = 'processing' and new.status in ('ready', 'cancelled'))
    or (old.status = 'ready' and new.status in ('dispatched', 'cancelled'))
    or (old.status = 'dispatched' and new.status = 'delivered')
  );

  if not transition_allowed then
    raise exception 'Order status transition from % to % is not allowed.'
      , old.status, new.status
      using errcode = '22023';
  end if;

  new.updated_at := now();
  return new;
end;
$;

revoke all on function private.guard_order_status_transition()
  from public, anon, authenticated;

create trigger orders_status_transition_guard
before update of status on public.orders
for each row execute function private.guard_order_status_transition();


-- Append status history from a private trigger. Client roles cannot write
-- directly to audit_events or execute this trigger function as an RPC.
create or replace function private.log_order_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  actor_id_value uuid := (select auth.uid());
begin
  if actor_id_value is null
     or not private.has_org_role(
       new.organisation_id,
       array['owner', 'admin', 'manager', 'staff']
     ) then
    raise exception 'An authorised workspace member is required to record this change.'
      using errcode = '42501';
  end if;

  insert into public.audit_events (
    organisation_id, actor_id, event_type, entity_type, entity_id, event_data
  )
  values (
    new.organisation_id,
    actor_id_value,
    'order.status_changed',
    'order',
    new.id,
    jsonb_build_object('from', old.status, 'to', new.status)
  );

  return null;
end;
$;

revoke all on function private.log_order_status_changed()
  from public, anon, authenticated;

create trigger orders_status_audit
after update of status on public.orders
for each row
when (old.status is distinct from new.status)
execute function private.log_order_status_changed();
