-- Enable XiAV's authenticated server actions to reach their existing RLS policies.
-- No delete privileges are added. Row access remains constrained by the existing
-- organization membership and role checks in each table's RLS policies.
grant insert on table
  public.organizations,
  public.customers,
  public.stock_movements,
  public.orders,
  public.order_items
to authenticated;

-- Atomically create a product and its optional opening stock.
-- SECURITY INVOKER preserves the authenticated caller's table grants and RLS.
create or replace function public.create_product_with_opening_stock(
  p_organization_id uuid,
  p_sku text,
  p_name text,
  p_category text,
  p_unit text,
  p_cost_price numeric,
  p_selling_price numeric,
  p_reorder_level numeric,
  p_initial_quantity numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_is_archived boolean;
  v_product public.products%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select o.is_archived
    into v_is_archived
  from public.organizations o
  where o.id = p_organization_id;

  if not found or v_is_archived is not false then
    raise exception 'This business workspace is unavailable or archived';
  end if;

  if not exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = v_user_id
      and om.role in ('owner', 'admin', 'manager')
  ) then
    raise exception 'You do not have permission to add products to this workspace';
  end if;

  if p_sku is null or char_length(btrim(p_sku)) not between 1 and 80
     or p_name is null or char_length(btrim(p_name)) not between 1 and 180
     or (p_category is not null and char_length(p_category) > 100)
     or p_unit is null or char_length(btrim(p_unit)) not between 1 and 24
     or p_selling_price is null or p_selling_price < 0
     or (p_cost_price is not null and p_cost_price < 0)
     or p_reorder_level is null or p_reorder_level < 0
     or p_initial_quantity is null or p_initial_quantity < 0
     or p_initial_quantity > 1000000000 then
    raise exception 'Product details or opening quantity are invalid';
  end if;

  insert into public.products (
    organization_id, sku, name, category, unit,
    cost_price, selling_price, reorder_level, is_active
  )
  values (
    p_organization_id, btrim(p_sku), btrim(p_name),
    nullif(btrim(coalesce(p_category, '')), ''),
    btrim(p_unit), p_cost_price, p_selling_price, p_reorder_level, true
  )
  returning * into v_product;

  if p_initial_quantity > 0 then
    insert into public.stock_movements (
      organization_id, product_id, movement_type, quantity_delta, note, recorded_by
    )
    values (
      p_organization_id, v_product.id, 'opening_balance', p_initial_quantity,
      'Opening stock recorded when this product was created in XiAV.',
      v_user_id
    );
  end if;

  return jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'sku', v_product.sku,
    'unit', v_product.unit,
    'initial_quantity', p_initial_quantity
  );
end;
$function$;

revoke all on function public.create_product_with_opening_stock(uuid,text,text,text,text,numeric,numeric,numeric,numeric)
  from public, anon;
grant execute on function public.create_product_with_opening_stock(uuid,text,text,text,text,numeric,numeric,numeric,numeric)
  to authenticated;
