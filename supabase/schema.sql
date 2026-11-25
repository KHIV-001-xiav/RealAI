-- XiAV core data foundation
-- This file is the reviewed schema source. Apply it only to the intended,
-- active XiAV Supabase project after the project identity is confirmed.
-- All customer and business records are tenant-scoped by organization_id.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  country_code char(2) not null default 'UG',
  default_currency char(3) not null default 'UGX',
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (country_code ~ '^[A-Z]{2}$'),
  check (default_currency ~ '^[A-Z]{3}$'),
  unique (id, created_by)
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner'
    check (role in ('owner', 'admin', 'manager', 'staff', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

-- An organization creator is automatically added as its first owner.
-- The function is private, has a fixed empty search_path, verifies auth.uid(),
-- and has no direct EXECUTE grant. It can only be reached by this trigger.
create or replace function private.add_organization_creator_as_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or auth.uid() is distinct from new.created_by then
    raise exception 'Organization creator must match the authenticated user';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.created_by, 'owner');

  return new;
end;
$$;

revoke all on function private.add_organization_creator_as_owner() from public, anon, authenticated;

drop trigger if exists organizations_add_creator_owner on public.organizations;
create trigger organizations_add_creator_owner
  after insert on public.organizations
  for each row execute function private.add_organization_creator_as_owner();

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  business_name text check (business_name is null or char_length(business_name) <= 160),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or char_length(email) <= 254),
  notes text check (notes is null or char_length(notes) <= 4000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  sku text not null check (char_length(sku) between 1 and 80),
  name text not null check (char_length(name) between 1 and 180),
  category text check (category is null or char_length(category) <= 100),
  unit text not null default 'unit' check (char_length(unit) between 1 and 24),
  cost_price numeric(14,2) check (cost_price is null or cost_price >= 0),
  selling_price numeric(14,2) not null default 0 check (selling_price >= 0),
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku),
  unique (organization_id, id)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_number text not null check (char_length(order_number) between 1 and 80),
  customer_id uuid,
  status text not null default 'draft'
    check (status in ('draft', 'confirmed', 'processing', 'fulfilled', 'cancelled')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partially_paid', 'paid', 'refunded', 'under_review')),
  currency char(3) not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, order_number),
  unique (organization_id, id),
  constraint orders_customer_same_organization
    foreign key (organization_id, customer_id)
    references public.customers (organization_id, id)
    on delete restrict
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null,
  product_id uuid,
  product_name_snapshot text not null check (char_length(product_name_snapshot) between 1 and 180),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  created_at timestamptz not null default now(),
  constraint order_items_order_same_organization
    foreign key (organization_id, order_id)
    references public.orders (organization_id, id)
    on delete cascade,
  constraint order_items_product_same_organization
    foreign key (organization_id, product_id)
    references public.products (organization_id, id)
    on delete restrict
);

-- Stock movements are append-only: corrections are represented by a new
-- compensating movement instead of rewriting history.
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid not null,
  order_id uuid,
  movement_type text not null
    check (movement_type in ('opening_balance', 'purchase', 'sale', 'return', 'adjustment', 'transfer_in', 'transfer_out')),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  note text check (note is null or char_length(note) <= 1000),
  recorded_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint stock_movements_product_same_organization
    foreign key (organization_id, product_id)
    references public.products (organization_id, id)
    on delete restrict,
  constraint stock_movements_order_same_organization
    foreign key (organization_id, order_id)
    references public.orders (organization_id, id)
    on delete restrict
);

-- Audit records are readable by tenant members but written only by trusted
-- server-side code after a business action has been authorised.
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  event_type text not null check (char_length(event_type) between 1 and 100),
  resource_type text not null check (char_length(resource_type) between 1 and 80),
  resource_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists organization_members_user_idx
  on public.organization_members (user_id, organization_id);
create index if not exists customers_org_name_idx
  on public.customers (organization_id, name);
create index if not exists products_org_name_idx
  on public.products (organization_id, name);
create index if not exists orders_org_created_idx
  on public.orders (organization_id, created_at desc);
create index if not exists order_items_org_order_idx
  on public.order_items (organization_id, order_id);
create index if not exists stock_movements_org_product_created_idx
  on public.stock_movements (organization_id, product_id, created_at desc);
create index if not exists audit_events_org_created_idx
  on public.audit_events (organization_id, created_at desc);

-- Cover child-side foreign keys so deletes, updates and joins remain efficient.
create index if not exists organizations_created_by_idx
  on public.organizations (created_by);
create index if not exists orders_org_customer_idx
  on public.orders (organization_id, customer_id);
create index if not exists order_items_org_product_idx
  on public.order_items (organization_id, product_id);
create index if not exists stock_movements_org_order_idx
  on public.stock_movements (organization_id, order_id);
create index if not exists stock_movements_recorded_by_idx
  on public.stock_movements (recorded_by);
create index if not exists audit_events_actor_id_idx
  on public.audit_events (actor_id);

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.audit_events enable row level security;

-- Profiles: a user can read and edit only their own profile.
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- A user sees only their own membership rows. This also makes membership
-- checks in tenant policies non-recursive and tenant-specific.
drop policy if exists organization_members_select_self on public.organization_members;
create policy organization_members_select_self on public.organization_members
  for select to authenticated using (user_id = (select auth.uid()));

-- Organizations can be created only for the authenticated creator. The
-- trigger above creates that user's owner membership in the same transaction.
drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or exists (
      select 1 from public.organization_members as om
      where om.organization_id = organizations.id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists organizations_insert_creator on public.organizations;
create policy organizations_insert_creator on public.organizations
  for insert to authenticated
  with check (created_by = (select auth.uid()));
drop policy if exists organizations_update_creator on public.organizations;
create policy organizations_update_creator on public.organizations
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

-- Customers: all members may read; staff and above may create/update;
-- only owner/admin/manager may archive or delete (deletion is not granted).
drop policy if exists customers_select_member on public.customers;
create policy customers_select_member on public.customers
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = customers.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists customers_insert_staff on public.customers;
create policy customers_insert_staff on public.customers
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = customers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );
drop policy if exists customers_update_staff on public.customers;
create policy customers_update_staff on public.customers
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = customers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = customers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

-- Products: reading is available to members; catalogue writes are limited
-- to owner/admin/manager. Staff will record stock movements instead.
drop policy if exists products_select_member on public.products;
create policy products_select_member on public.products
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = products.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists products_insert_manager on public.products;
create policy products_insert_manager on public.products
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = products.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
    )
  );
drop policy if exists products_update_manager on public.products;
create policy products_update_manager on public.products
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = products.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = products.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
    )
  );

-- Orders and items: all members may read, staff and above may create/update.
drop policy if exists orders_select_member on public.orders;
create policy orders_select_member on public.orders
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = orders.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists orders_insert_staff on public.orders;
create policy orders_insert_staff on public.orders
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );
drop policy if exists orders_update_staff on public.orders;
create policy orders_update_staff on public.orders
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

drop policy if exists order_items_select_member on public.order_items;
create policy order_items_select_member on public.order_items
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = order_items.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists order_items_insert_staff on public.order_items;
create policy order_items_insert_staff on public.order_items
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = order_items.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );
drop policy if exists order_items_update_staff on public.order_items;
create policy order_items_update_staff on public.order_items
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = order_items.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = order_items.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

-- Stock is an append-only ledger. There are intentionally no UPDATE/DELETE
-- policies and no such grants.
drop policy if exists stock_movements_select_member on public.stock_movements;
create policy stock_movements_select_member on public.stock_movements
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = stock_movements.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists stock_movements_insert_staff on public.stock_movements;
create policy stock_movements_insert_staff on public.stock_movements
  for insert to authenticated with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1 from public.organization_members as om
      where om.organization_id = stock_movements.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

-- Audit history is tenant-readable and application-server writable only.
drop policy if exists audit_events_select_member on public.audit_events;
create policy audit_events_select_member on public.audit_events
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = audit_events.organization_id
        and om.user_id = (select auth.uid())
    )
  );

-- Supabase's newer projects do not automatically expose new public tables to
-- the Data API. Grant only the required authenticated operations; RLS above
-- remains the row-level boundary. Anonymous clients receive no table grants.
-- Revoke only XiAV's tables; do not alter privileges on unrelated project tables.
revoke all on table
  public.profiles,
  public.organizations,
  public.organization_members,
  public.customers,
  public.products,
  public.orders,
  public.order_items,
  public.stock_movements,
  public.audit_events
from public, anon, authenticated;

grant usage on schema public to authenticated;

grant select on public.profiles to authenticated;
grant insert (id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select on public.organizations to authenticated;
grant insert (name, slug, country_code, default_currency, created_by)
  on public.organizations to authenticated;
grant update (name, slug, country_code, default_currency)
  on public.organizations to authenticated;

grant select on public.organization_members to authenticated;

grant select on public.customers to authenticated;
grant insert (organization_id, name, business_name, phone, email, notes, is_active)
  on public.customers to authenticated;
grant update (name, business_name, phone, email, notes, is_active)
  on public.customers to authenticated;

grant select on public.products to authenticated;
grant insert (organization_id, sku, name, category, unit, cost_price, selling_price, reorder_level, is_active)
  on public.products to authenticated;
grant update (sku, name, category, unit, cost_price, selling_price, reorder_level, is_active)
  on public.products to authenticated;

grant select on public.orders to authenticated;
grant insert (organization_id, order_number, customer_id, status, payment_status, currency, total_amount, notes)
  on public.orders to authenticated;
grant update (order_number, customer_id, status, payment_status, currency, total_amount, notes)
  on public.orders to authenticated;

grant select on public.order_items to authenticated;
grant insert (organization_id, order_id, product_id, product_name_snapshot, quantity, unit_price)
  on public.order_items to authenticated;
grant update (product_id, product_name_snapshot, quantity, unit_price)
  on public.order_items to authenticated;

grant select on public.stock_movements to authenticated;
grant insert (organization_id, product_id, order_id, movement_type, quantity_delta, note, recorded_by)
  on public.stock_movements to authenticated;

grant select on public.audit_events to authenticated;
