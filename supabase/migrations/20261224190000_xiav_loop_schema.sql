-- Business-loop records: listings, receipts, riders, buyer tracking,
-- shop suppliers and purchase orders. Existing tables are only extended.
-- Safe to run on the live database. Does not rewrite existing business rows.

alter table public.organizations
  add column if not exists buyer_confirm_days integer not null default 3;

alter table public.organizations
  drop constraint if exists organizations_buyer_confirm_days_check;
alter table public.organizations
  add constraint organizations_buyer_confirm_days_check
  check (buyer_confirm_days between 1 and 30);

alter table public.products
  add column if not exists description text;
alter table public.products
  add column if not exists reorder_quantity numeric(14,3) not null default 0;
alter table public.products
  add column if not exists preferred_supplier_id uuid;

alter table public.products
  drop constraint if exists products_description_length;
alter table public.products
  add constraint products_description_length
  check (description is null or char_length(description) <= 2000);

alter table public.products
  drop constraint if exists products_reorder_quantity_check;
alter table public.products
  add constraint products_reorder_quantity_check
  check (reorder_quantity >= 0);

alter table public.orders
  add column if not exists receipt_number text;
alter table public.orders
  add column if not exists receipt_token text;
alter table public.orders
  add column if not exists track_token text;
alter table public.orders
  add column if not exists receipt_sent_at timestamptz;
alter table public.orders
  add column if not exists buyer_confirmed_at timestamptz;
alter table public.orders
  add column if not exists disputed_at timestamptz;
alter table public.orders
  add column if not exists dispute_note text;
alter table public.orders
  add column if not exists auto_completed_at timestamptz;
alter table public.orders
  add column if not exists needs_delivery boolean not null default false;
alter table public.orders
  add column if not exists dropoff_landmark text;
alter table public.orders
  add column if not exists customer_phone_snapshot text;
alter table public.orders
  add column if not exists customer_email_snapshot text;
alter table public.orders
  add column if not exists customer_name_snapshot text;

create unique index if not exists orders_receipt_token_uidx
  on public.orders (receipt_token)
  where receipt_token is not null;
create unique index if not exists orders_track_token_uidx
  on public.orders (track_token)
  where track_token is not null;
create unique index if not exists orders_org_receipt_number_uidx
  on public.orders (organization_id, receipt_number)
  where receipt_number is not null;

create table if not exists public.shop_suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  phone text check (phone is null or char_length(phone) <= 40),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 40),
  email text check (email is null or char_length(email) <= 254),
  supplies_what text check (supplies_what is null or char_length(supplies_what) <= 240),
  usual_price numeric(14,2) check (usual_price is null or usual_price >= 0),
  lead_time_days integer not null default 3 check (lead_time_days between 0 and 90),
  kind text not null default 'finished_goods'
    check (kind in ('raw_material', 'finished_goods', 'both')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table if not exists public.product_suppliers (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid not null,
  supplier_id uuid not null,
  rank integer not null default 1 check (rank between 1 and 20),
  usual_price numeric(14,2) check (usual_price is null or usual_price >= 0),
  created_at timestamptz not null default now(),
  primary key (product_id, supplier_id),
  constraint product_suppliers_product_same_org
    foreign key (organization_id, product_id)
    references public.products (organization_id, id)
    on delete cascade,
  constraint product_suppliers_supplier_same_org
    foreign key (organization_id, supplier_id)
    references public.shop_suppliers (organization_id, id)
    on delete cascade
);

alter table public.products
  drop constraint if exists products_preferred_supplier_fk;
alter table public.products
  add constraint products_preferred_supplier_fk
  foreign key (organization_id, preferred_supplier_id)
  references public.shop_suppliers (organization_id, id)
  on delete set null;

create table if not exists public.delivery_riders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  phone text not null check (char_length(phone) between 8 and 40),
  area_landmark text check (area_landmark is null or char_length(area_landmark) <= 180),
  latitude numeric(9,6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9,6) check (longitude is null or longitude between -180 and 180),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table if not exists public.delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null,
  rider_id uuid,
  public_token text not null unique,
  status text not null default 'waiting_for_rider'
    check (status in ('waiting_for_rider', 'picked_up', 'delivered', 'cancelled')),
  pickup_landmark text check (pickup_landmark is null or char_length(pickup_landmark) <= 180),
  dropoff_landmark text check (dropoff_landmark is null or char_length(dropoff_landmark) <= 180),
  customer_phone text check (customer_phone is null or char_length(customer_phone) <= 40),
  item_count numeric(14,3) not null default 0 check (item_count >= 0),
  suggested_reason text check (suggested_reason is null or char_length(suggested_reason) <= 240),
  picked_up_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint delivery_jobs_order_same_org
    foreign key (organization_id, order_id)
    references public.orders (organization_id, id)
    on delete cascade,
  constraint delivery_jobs_rider_same_org
    foreign key (organization_id, rider_id)
    references public.delivery_riders (organization_id, id)
    on delete set null
);

create unique index if not exists delivery_jobs_open_order_uidx
  on public.delivery_jobs (order_id)
  where status <> 'cancelled';

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  supplier_id uuid not null,
  product_id uuid,
  po_number text not null check (char_length(po_number) between 1 and 80),
  public_token text unique,
  status text not null default 'drafted'
    check (status in (
      'drafted', 'waiting_ok', 'approved', 'sent', 'accepted',
      'declined', 'received', 'cancelled', 'no_reply'
    )),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) check (unit_price is null or unit_price >= 0),
  currency char(3) not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  product_name_snapshot text not null check (char_length(product_name_snapshot) between 1 and 180),
  unit_snapshot text not null default 'unit' check (char_length(unit_snapshot) between 1 and 24),
  expected_delivery_date date,
  supplier_note text check (supplier_note is null or char_length(supplier_note) <= 500),
  sent_at timestamptz,
  accepted_at timestamptz,
  declined_at timestamptz,
  received_at timestamptz,
  lead_time_days integer not null default 3 check (lead_time_days between 0 and 90),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, po_number),
  unique (organization_id, id),
  constraint purchase_orders_supplier_same_org
    foreign key (organization_id, supplier_id)
    references public.shop_suppliers (organization_id, id)
    on delete restrict,
  constraint purchase_orders_product_same_org
    foreign key (organization_id, product_id)
    references public.products (organization_id, id)
    on delete set null
);

create unique index if not exists purchase_orders_open_product_uidx
  on public.purchase_orders (organization_id, product_id)
  where product_id is not null
    and status in ('drafted', 'waiting_ok', 'approved', 'sent', 'accepted');

create table if not exists public.shop_activity (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('needs_you', 'xiav_did')),
  title text not null check (char_length(title) between 1 and 180),
  detail text check (detail is null or char_length(detail) <= 500),
  href text check (href is null or char_length(href) <= 240),
  resource_type text check (resource_type is null or char_length(resource_type) <= 80),
  resource_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists shop_suppliers_org_name_idx
  on public.shop_suppliers (organization_id, name);
create index if not exists product_suppliers_org_product_idx
  on public.product_suppliers (organization_id, product_id, rank);
create index if not exists delivery_riders_org_active_idx
  on public.delivery_riders (organization_id, is_active, name);
create index if not exists delivery_jobs_org_status_idx
  on public.delivery_jobs (organization_id, status, created_at desc);
create index if not exists delivery_jobs_order_idx
  on public.delivery_jobs (order_id);
create index if not exists purchase_orders_org_status_idx
  on public.purchase_orders (organization_id, status, created_at desc);
create index if not exists purchase_orders_supplier_idx
  on public.purchase_orders (supplier_id, created_at desc);
create index if not exists shop_activity_org_created_idx
  on public.shop_activity (organization_id, created_at desc);
create index if not exists products_preferred_supplier_idx
  on public.products (preferred_supplier_id)
  where preferred_supplier_id is not null;

alter table public.shop_suppliers enable row level security;
alter table public.product_suppliers enable row level security;
alter table public.delivery_riders enable row level security;
alter table public.delivery_jobs enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.shop_activity enable row level security;

revoke all on table
  public.shop_suppliers,
  public.product_suppliers,
  public.delivery_riders,
  public.delivery_jobs,
  public.purchase_orders,
  public.shop_activity
from public, anon, authenticated;

grant select, insert, update on table public.shop_suppliers to authenticated;
grant select, insert, update, delete on table public.product_suppliers to authenticated;
grant select, insert, update on table public.delivery_riders to authenticated;
grant select, insert, update on table public.delivery_jobs to authenticated;
grant select, insert, update on table public.purchase_orders to authenticated;
grant select, insert on table public.shop_activity to authenticated;

grant update (
  description, reorder_quantity, preferred_supplier_id
) on public.products to authenticated;
grant update (
  receipt_number, receipt_token, track_token, receipt_sent_at,
  buyer_confirmed_at, disputed_at, dispute_note, auto_completed_at,
  needs_delivery, dropoff_landmark, customer_phone_snapshot,
  customer_email_snapshot, customer_name_snapshot
) on public.orders to authenticated;
grant update (buyer_confirm_days) on public.organizations to authenticated;
grant select (description) on table public.products to anon;

-- Member policies: tenant isolation stays on organization membership.
drop policy if exists shop_suppliers_select_member on public.shop_suppliers;
create policy shop_suppliers_select_member on public.shop_suppliers
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = shop_suppliers.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists shop_suppliers_write_staff on public.shop_suppliers;
create policy shop_suppliers_write_staff on public.shop_suppliers
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = shop_suppliers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );
drop policy if exists shop_suppliers_update_staff on public.shop_suppliers;
create policy shop_suppliers_update_staff on public.shop_suppliers
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = shop_suppliers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = shop_suppliers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

drop policy if exists product_suppliers_select_member on public.product_suppliers;
create policy product_suppliers_select_member on public.product_suppliers
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = product_suppliers.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists product_suppliers_write_manager on public.product_suppliers;
create policy product_suppliers_write_manager on public.product_suppliers
  for all to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = product_suppliers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = product_suppliers.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
    )
  );

drop policy if exists delivery_riders_select_member on public.delivery_riders;
create policy delivery_riders_select_member on public.delivery_riders
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_riders.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists delivery_riders_insert_staff on public.delivery_riders;
create policy delivery_riders_insert_staff on public.delivery_riders
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = delivery_riders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );
drop policy if exists delivery_riders_update_staff on public.delivery_riders;
create policy delivery_riders_update_staff on public.delivery_riders
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_riders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_riders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

drop policy if exists delivery_jobs_select_member on public.delivery_jobs;
create policy delivery_jobs_select_member on public.delivery_jobs
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_jobs.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists delivery_jobs_insert_staff on public.delivery_jobs;
create policy delivery_jobs_insert_staff on public.delivery_jobs
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = delivery_jobs.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );
drop policy if exists delivery_jobs_update_staff on public.delivery_jobs;
create policy delivery_jobs_update_staff on public.delivery_jobs
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_jobs.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = delivery_jobs.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

drop policy if exists purchase_orders_select_member on public.purchase_orders;
create policy purchase_orders_select_member on public.purchase_orders
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = purchase_orders.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists purchase_orders_insert_staff on public.purchase_orders;
create policy purchase_orders_insert_staff on public.purchase_orders
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = purchase_orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );
drop policy if exists purchase_orders_update_staff on public.purchase_orders;
create policy purchase_orders_update_staff on public.purchase_orders
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = purchase_orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = purchase_orders.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
    )
  );

drop policy if exists shop_activity_select_member on public.shop_activity;
create policy shop_activity_select_member on public.shop_activity
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = shop_activity.organization_id
        and om.user_id = (select auth.uid())
    )
  );
drop policy if exists shop_activity_insert_member on public.shop_activity;
create policy shop_activity_insert_member on public.shop_activity
  for insert to authenticated with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = shop_activity.organization_id
        and om.user_id = (select auth.uid())
    )
  );

alter table public.approval_requests
  drop constraint if exists approval_requests_action_type_check;
alter table public.approval_requests
  add constraint approval_requests_action_type_check
  check (action_type in (
    'create_customer',
    'update_customer',
    'create_product',
    'update_product',
    'receive_stock',
    'create_order',
    'confirm_order',
    'cancel_order',
    'fulfill_order',
    'record_payment',
    'publish_listing',
    'send_purchase_order'
  ));
