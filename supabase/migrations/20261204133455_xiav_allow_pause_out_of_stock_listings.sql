-- Allow sellers to pause an out-of-stock listing without changing or
-- deleting its last advertised quantity. Active listings remain stock-capped.
create or replace function private.guard_business_supply_listing_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recorded_stock numeric(14,3);
begin
  if new.is_active is not true then
    return new;
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if new.available_quantity > greatest(v_recorded_stock, 0) then
    raise exception
      'Listed supply cannot exceed recorded inventory. Record received stock in Inventory first.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_business_supply_listing_stock()
  from public, anon, authenticated;
