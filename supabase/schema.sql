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
    references public.products (id, organisation_id) on delete restrict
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
  and (actor_id is null or actor_id = (select auth.uid()))
);

create policy "members can read orders"
on public.orders for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can create orders"
on public.orders for insert to authenticated
with check (
  private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff'])
  and (created_by is null or created_by = (select auth.uid()))
);

create policy "staff can update orders"
on public.orders for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "members can read order items"
on public.order_items for select to authenticated
using (private.is_org_member(organisation_id));

create policy "staff can create order items"
on public.order_items for insert to authenticated
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "staff can update order items"
on public.order_items for update to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']))
with check (private.has_org_role(organisation_id, array['owner', 'admin', 'manager', 'staff']));

create policy "admins can read audit events"
on public.audit_events for select to authenticated
using (private.has_org_role(organisation_id, array['owner', 'admin']));

create policy "members can append audit events"
on public.audit_events for insert to authenticated
with check (
  private.is_org_member(organisation_id)
  and (actor_id is null or actor_id = (select auth.uid()))
);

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
grant update (status, currency, total_minor, notes, updated_at)
  on public.orders to authenticated;

grant select, insert on public.order_items to authenticated;
grant update (description, quantity, unit_price_minor, line_total_minor)
  on public.order_items to authenticated;

grant select, insert on public.audit_events to authenticated;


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
