create or replace function public.xiav_enforce_plan_resource_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_plan_id text;
  v_metric text;
  v_limit bigint;
  v_used bigint;
begin
  v_organization_id := new.organization_id;
  v_metric := tg_argv[0];

  if tg_op = 'UPDATE' then
    if v_metric in ('products','customers') then
      if coalesce((to_jsonb(new) ->> 'is_active')::boolean, true) is not true then
        return new;
      end if;
      if coalesce((to_jsonb(old) ->> 'is_active')::boolean, true) is true
         and old.organization_id = new.organization_id then
        return new;
      end if;
    elsif v_metric = 'teamMembers' then
      if old.organization_id = new.organization_id then
        return new;
      end if;
    elsif v_metric in ('ordersPerMonth','cashBookEntriesPerMonth') then
      if old.organization_id = new.organization_id
         and old.created_at = new.created_at then
        return new;
      end if;
    end if;
  elsif v_metric in ('products','customers') then
    if coalesce((to_jsonb(new) ->> 'is_active')::boolean, true) is not true then
      return new;
    end if;
  end if;

  perform 1 from public.organizations where id = v_organization_id for update;

  v_plan_id := public.xiav_effective_plan_id(v_organization_id);
  select nullif(pc.limits ->> v_metric, 'null')::bigint
    into v_limit
  from public.xiav_plan_catalog pc
  where pc.plan_id = v_plan_id;

  if v_limit is null then
    return new;
  end if;

  if v_metric = 'products' then
    select count(*) into v_used from public.products
    where organization_id = v_organization_id and is_active = true;
  elsif v_metric = 'customers' then
    select count(*) into v_used from public.customers
    where organization_id = v_organization_id and is_active = true;
  elsif v_metric = 'teamMembers' then
    select count(*) into v_used from public.organization_members
    where organization_id = v_organization_id;
  elsif v_metric = 'ordersPerMonth' then
    select count(*) into v_used from public.orders
    where organization_id = v_organization_id
      and created_at >= date_trunc('month', timezone('Africa/Kampala', now())) at time zone 'Africa/Kampala'
      and created_at < (date_trunc('month', timezone('Africa/Kampala', now())) + interval '1 month') at time zone 'Africa/Kampala';
  elsif v_metric = 'cashBookEntriesPerMonth' then
    select count(*) into v_used from public.cash_book_entries
    where organization_id = v_organization_id
      and created_at >= date_trunc('month', timezone('Africa/Kampala', now())) at time zone 'Africa/Kampala'
      and created_at < (date_trunc('month', timezone('Africa/Kampala', now())) + interval '1 month') at time zone 'Africa/Kampala';
  else
    raise exception 'Unknown XiAV plan resource metric.' using errcode = '22023';
  end if;

  if v_used >= v_limit then
    raise exception 'This workspace has reached its current XiAV plan limit for % (%). Upgrade the plan to continue.',
      v_metric, v_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

drop trigger if exists xiav_plan_limit_products on public.products;
create trigger xiav_plan_limit_products
before insert or update of is_active, organization_id on public.products
for each row execute function public.xiav_enforce_plan_resource_limit('products');

drop trigger if exists xiav_plan_limit_customers on public.customers;
create trigger xiav_plan_limit_customers
before insert or update of is_active, organization_id on public.customers
for each row execute function public.xiav_enforce_plan_resource_limit('customers');

drop trigger if exists xiav_plan_limit_team_members on public.organization_members;
create trigger xiav_plan_limit_team_members
before insert or update of organization_id on public.organization_members
for each row execute function public.xiav_enforce_plan_resource_limit('teamMembers');

drop trigger if exists xiav_plan_limit_orders on public.orders;
create trigger xiav_plan_limit_orders
before insert or update of organization_id, created_at on public.orders
for each row execute function public.xiav_enforce_plan_resource_limit('ordersPerMonth');

drop trigger if exists xiav_plan_limit_cash_book on public.cash_book_entries;
create trigger xiav_plan_limit_cash_book
before insert or update of organization_id, created_at on public.cash_book_entries
for each row execute function public.xiav_enforce_plan_resource_limit('cashBookEntriesPerMonth');
