-- Return only the signed-in buyer's own demand rows without disclosing
-- the internal auth user id to matched suppliers.
create or replace function public.list_my_demand_requests()
returns table (
  id uuid,
  title text,
  description text,
  category text,
  quantity numeric,
  unit text,
  max_unit_price numeric,
  currency character(3),
  country_code character(2),
  district text,
  city text,
  needed_by date,
  status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    dr.id,
    dr.title,
    dr.description,
    dr.category,
    dr.quantity,
    dr.unit,
    dr.max_unit_price,
    dr.currency,
    dr.country_code,
    dr.district,
    dr.city,
    dr.needed_by,
    dr.status,
    dr.created_at
  from public.demand_requests dr
  where dr.user_id = (select auth.uid())
  order by dr.created_at desc
  limit 50;
$function$;

revoke all on function public.list_my_demand_requests() from public, anon, authenticated;
grant execute on function public.list_my_demand_requests() to authenticated;
