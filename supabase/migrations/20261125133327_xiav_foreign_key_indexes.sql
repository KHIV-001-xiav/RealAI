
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
