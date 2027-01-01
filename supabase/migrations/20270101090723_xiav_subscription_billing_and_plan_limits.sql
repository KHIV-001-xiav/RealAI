-- XiAV subscription foundation: UGX plan catalogue, workspace subscriptions,
-- owner/admin upgrade requests, private usage metering, and database-side caps.
-- Additive only. Existing merchant payment tables and credentials are untouched.

create table if not exists public.xiav_plan_catalog (
  plan_id text primary key check (plan_id in ('free','start','pro','business','enterprise')),
  display_name text not null,
  currency char(3) not null default 'UGX' check (currency = 'UGX'),
  monthly_price_ugx bigint,
  annual_price_ugx bigint,
  limits jsonb not null check (jsonb_typeof(limits) = 'object'),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  is_public boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint xiav_plan_catalog_prices_nonnegative check (
    (monthly_price_ugx is null or monthly_price_ugx >= 0)
    and (annual_price_ugx is null or annual_price_ugx >= 0)
  )
);

insert into public.xiav_plan_catalog
  (plan_id, display_name, monthly_price_ugx, annual_price_ugx, limits, features, is_public, sort_order)
values
  ('free', 'Free', 0, 0,
   '{"teamMembers":1,"products":80,"customers":150,"ordersPerMonth":500,"cashBookEntriesPerMonth":1000,"aiQuestionsPerDay":20,"marketingDraftsPerDay":3}'::jsonb,
   '{"aiAssistant":true,"marketingAgent":true,"advancedInsights":false,"prioritySupport":false,"multiLocation":false}'::jsonb,
   true, 0),
  ('start', 'Start', 20000, 200000,
   '{"teamMembers":2,"products":500,"customers":500,"ordersPerMonth":1500,"cashBookEntriesPerMonth":3000,"aiQuestionsPerDay":35,"marketingDraftsPerDay":8}'::jsonb,
   '{"aiAssistant":true,"marketingAgent":true,"advancedInsights":false,"prioritySupport":false,"multiLocation":false}'::jsonb,
   true, 1),
  ('pro', 'Pro', 59000, 590000,
   '{"teamMembers":5,"products":2500,"customers":5000,"ordersPerMonth":5000,"cashBookEntriesPerMonth":10000,"aiQuestionsPerDay":100,"marketingDraftsPerDay":25}'::jsonb,
   '{"aiAssistant":true,"marketingAgent":true,"advancedInsights":true,"prioritySupport":false,"multiLocation":false}'::jsonb,
   true, 2),
  ('business', 'Business', 149000, 1490000,
   '{"teamMembers":20,"products":20000,"customers":50000,"ordersPerMonth":20000,"cashBookEntriesPerMonth":50000,"aiQuestionsPerDay":300,"marketingDraftsPerDay":80}'::jsonb,
   '{"aiAssistant":true,"marketingAgent":true,"advancedInsights":true,"prioritySupport":true,"multiLocation":false}'::jsonb,
   true, 3),
  ('enterprise', 'Enterprise', null, null,
   '{"teamMembers":null,"products":null,"customers":null,"ordersPerMonth":null,"cashBookEntriesPerMonth":null,"aiQuestionsPerDay":null,"marketingDraftsPerDay":null}'::jsonb,
   '{"aiAssistant":true,"marketingAgent":true,"advancedInsights":true,"prioritySupport":true,"multiLocation":false,"customIntegrations":true}'::jsonb,
   true, 4)
on conflict (plan_id) do update set
  display_name = excluded.display_name,
  currency = excluded.currency,
  monthly_price_ugx = excluded.monthly_price_ugx,
  annual_price_ugx = excluded.annual_price_ugx,
  limits = excluded.limits,
  features = excluded.features,
  is_public = excluded.is_public,
  sort_order = excluded.sort_order,
  updated_at = now();

create table if not exists public.organization_subscriptions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan_id text not null references public.xiav_plan_catalog(plan_id),
  status text not null default 'active'
    check (status in ('active','trialing','past_due','cancelled','expired')),
  billing_cycle text
    check (billing_cycle is null or billing_cycle in ('monthly','annual')),
  current_period_start date,
  current_period_end date,
  grace_period_ends_at timestamptz,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  activated_at timestamptz,
  activated_by uuid references auth.users(id) on delete set null,
  internal_note text check (internal_note is null or char_length(internal_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint xiav_subscription_period_valid check (
    current_period_end is null or current_period_start is null or current_period_end >= current_period_start
  ),
  constraint xiav_subscription_trial_valid check (
    trial_ends_at is null or trial_started_at is null or trial_ends_at > trial_started_at
  )
);

create table if not exists public.organization_subscription_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  plan_id text not null references public.xiav_plan_catalog(plan_id),
  request_type text not null default 'subscription'
    check (request_type in ('subscription','trial')),
  billing_cycle text
    check (billing_cycle is null or billing_cycle in ('monthly','annual')),
  status text not null default 'pending'
    check (status in ('pending','in_review','approved','declined','cancelled')),
  notes text check (notes is null or char_length(notes) <= 500),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint xiav_trial_request_valid check (
    (request_type = 'trial' and plan_id = 'pro' and billing_cycle is null)
    or (request_type = 'subscription' and plan_id <> 'free'
        and ((plan_id = 'enterprise' and billing_cycle is null)
          or (plan_id <> 'enterprise' and billing_cycle in ('monthly','annual'))))
  )
);

create unique index if not exists xiav_one_open_subscription_request_per_org
  on public.organization_subscription_requests (organization_id)
  where status in ('pending','in_review');

create index if not exists xiav_subscription_requests_owner_time_idx
  on public.organization_subscription_requests (requested_by, created_at desc);

create table if not exists public.subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  subscription_request_id uuid references public.organization_subscription_requests(id) on delete set null,
  invoice_number text not null unique,
  plan_id text not null references public.xiav_plan_catalog(plan_id),
  billing_cycle text not null check (billing_cycle in ('monthly','annual')),
  amount_ugx bigint not null check (amount_ugx > 0),
  currency char(3) not null default 'UGX' check (currency = 'UGX'),
  status text not null default 'issued'
    check (status in ('draft','issued','paid','overdue','void','refunded')),
  period_start date,
  period_end date,
  due_at timestamptz,
  payment_provider text check (payment_provider is null or payment_provider in ('pesapal','flutterwave','bank','mobile_money','cash','other')),
  payment_reference text check (payment_reference is null or char_length(payment_reference) <= 160),
  payment_verified_at timestamptz,
  payment_verified_by uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists xiav_subscription_invoices_org_time_idx
  on public.subscription_invoices (organization_id, created_at desc);

create table if not exists public.organization_plan_usage (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_start date not null,
  metric text not null check (metric in ('ai_questions','marketing_drafts')),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, period_start, metric)
);

-- Existing organisations are placed on Free without changing their business data.
insert into public.organization_subscriptions (organization_id, plan_id, status, current_period_start)
select id, 'free', 'active', current_date
from public.organizations
on conflict (organization_id) do nothing;

create or replace function public.xiav_bootstrap_organization_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.organization_subscriptions
    (organization_id, plan_id, status, current_period_start)
  values
    (new.id, 'free', 'active', current_date)
  on conflict (organization_id) do nothing;
  return new;
end;
$function$;

revoke all on function public.xiav_bootstrap_organization_subscription() from public, anon, authenticated;

drop trigger if exists a_xiav_bootstrap_subscription on public.organizations;
create trigger a_xiav_bootstrap_subscription
after insert on public.organizations
for each row execute function public.xiav_bootstrap_organization_subscription();

create or replace function public.xiav_effective_plan_id(p_organization_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_plan_id text;
  v_status text;
  v_period_end date;
  v_trial_end timestamptz;
  v_grace_end timestamptz;
begin
  select s.plan_id, s.status, s.current_period_end, s.trial_ends_at, s.grace_period_ends_at
    into v_plan_id, v_status, v_period_end, v_trial_end, v_grace_end
  from public.organization_subscriptions s
  where s.organization_id = p_organization_id;

  if not found or v_plan_id = 'free' then
    return 'free';
  end if;

  if v_status = 'active' and v_period_end >= current_date then
    return v_plan_id;
  end if;
  if v_status = 'trialing' and v_trial_end > now() then
    return v_plan_id;
  end if;
  if v_status = 'past_due' and v_grace_end > now() then
    return v_plan_id;
  end if;

  return 'free';
end;
$function$;

revoke all on function public.xiav_effective_plan_id(uuid) from public, anon, authenticated;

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

  if tg_op = 'UPDATE' and v_metric in ('products','customers') then
    if coalesce((to_jsonb(new) ->> 'is_active')::boolean, true) is not true
       or coalesce((to_jsonb(old) ->> 'is_active')::boolean, true) is true then
      return new;
    end if;
  elsif v_metric in ('products','customers') then
    if coalesce((to_jsonb(new) ->> 'is_active')::boolean, true) is not true then
      return new;
    end if;
  end if;

  -- Serialise concurrent creates for a workspace before checking its cap.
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

revoke all on function public.xiav_enforce_plan_resource_limit() from public, anon, authenticated;

drop trigger if exists xiav_plan_limit_products on public.products;
create trigger xiav_plan_limit_products
before insert or update of is_active on public.products
for each row execute function public.xiav_enforce_plan_resource_limit('products');

drop trigger if exists xiav_plan_limit_customers on public.customers;
create trigger xiav_plan_limit_customers
before insert or update of is_active on public.customers
for each row execute function public.xiav_enforce_plan_resource_limit('customers');

drop trigger if exists xiav_plan_limit_team_members on public.organization_members;
create trigger xiav_plan_limit_team_members
before insert on public.organization_members
for each row execute function public.xiav_enforce_plan_resource_limit('teamMembers');

drop trigger if exists xiav_plan_limit_orders on public.orders;
create trigger xiav_plan_limit_orders
before insert on public.orders
for each row execute function public.xiav_enforce_plan_resource_limit('ordersPerMonth');

drop trigger if exists xiav_plan_limit_cash_book on public.cash_book_entries;
create trigger xiav_plan_limit_cash_book
before insert on public.cash_book_entries
for each row execute function public.xiav_enforce_plan_resource_limit('cashBookEntriesPerMonth');

create or replace function public.consume_xiav_plan_usage(
  p_organization_id uuid,
  p_metric text,
  p_amount integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_plan_id text;
  v_limit bigint;
  v_used integer;
  v_period_start date := timezone('Africa/Kampala', now())::date;
begin
  if v_user_id is null then
    raise exception 'Sign in is required.' using errcode = '28000';
  end if;
  if p_organization_id is null
     or p_metric not in ('ai_questions','marketing_drafts')
     or p_amount is null or p_amount < 1 or p_amount > 20 then
    raise exception 'Invalid XiAV usage request.' using errcode = '22023';
  end if;

  select m.role into v_role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_organization_id
    and m.user_id = v_user_id
    and o.is_archived = false;

  if not found then
    raise exception 'You do not have access to this XiAV business.' using errcode = '42501';
  end if;

  v_plan_id := public.xiav_effective_plan_id(p_organization_id);

  select nullif(pc.limits ->> case p_metric
    when 'ai_questions' then 'aiQuestionsPerDay'
    when 'marketing_drafts' then 'marketingDraftsPerDay'
    else ''
  end, 'null')::bigint
  into v_limit
  from public.xiav_plan_catalog pc
  where pc.plan_id = v_plan_id;

  insert into public.organization_plan_usage (organization_id, period_start, metric, used)
  values (p_organization_id, v_period_start, p_metric, p_amount)
  on conflict (organization_id, period_start, metric)
  do update set
    used = public.organization_plan_usage.used + excluded.used,
    updated_at = now()
  where v_limit is null
     or public.organization_plan_usage.used + excluded.used <= v_limit
  returning used into v_used;

  if v_used is null then
    select u.used into v_used
    from public.organization_plan_usage u
    where u.organization_id = p_organization_id
      and u.period_start = v_period_start
      and u.metric = p_metric;

    return jsonb_build_object(
      'allowed', false,
      'metric', p_metric,
      'planId', v_plan_id,
      'limit', v_limit,
      'used', coalesce(v_used, 0),
      'remaining', greatest(coalesce(v_limit, 0) - coalesce(v_used, 0), 0),
      'periodStart', v_period_start
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'metric', p_metric,
    'planId', v_plan_id,
    'limit', v_limit,
    'used', v_used,
    'remaining', case when v_limit is null then null else greatest(v_limit - v_used, 0) end,
    'periodStart', v_period_start
  );
end;
$function$;

revoke all on function public.consume_xiav_plan_usage(uuid, text, integer) from public, anon;
grant execute on function public.consume_xiav_plan_usage(uuid, text, integer) to authenticated;

-- Client roles can read the public catalogue; subscription records remain read-only.
alter table public.xiav_plan_catalog enable row level security;
revoke all on public.xiav_plan_catalog from anon, authenticated;
grant select on public.xiav_plan_catalog to anon, authenticated;
drop policy if exists xiav_plan_catalog_public_read on public.xiav_plan_catalog;
create policy xiav_plan_catalog_public_read on public.xiav_plan_catalog
for select to anon, authenticated using (is_public = true);

alter table public.organization_subscriptions enable row level security;
revoke all on public.organization_subscriptions from anon, authenticated;
grant select on public.organization_subscriptions to authenticated;
drop policy if exists xiav_subscription_member_read on public.organization_subscriptions;
create policy xiav_subscription_member_read on public.organization_subscriptions
for select to authenticated
using (exists (
  select 1 from public.organization_members m
  where m.organization_id = organization_subscriptions.organization_id
    and m.user_id = (select auth.uid())
));

alter table public.organization_subscription_requests enable row level security;
revoke all on public.organization_subscription_requests from anon, authenticated;
grant select, insert on public.organization_subscription_requests to authenticated;
drop policy if exists xiav_subscription_request_owner_read on public.organization_subscription_requests;
create policy xiav_subscription_request_owner_read on public.organization_subscription_requests
for select to authenticated
using (exists (
  select 1 from public.organization_members m
  where m.organization_id = organization_subscription_requests.organization_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));
drop policy if exists xiav_subscription_request_owner_insert on public.organization_subscription_requests;
create policy xiav_subscription_request_owner_insert on public.organization_subscription_requests
for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
  and exists (
    select 1 from public.organization_members m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = organization_subscription_requests.organization_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin')
      and o.is_archived = false
  )
);

alter table public.subscription_invoices enable row level security;
revoke all on public.subscription_invoices from anon, authenticated;
grant select on public.subscription_invoices to authenticated;
drop policy if exists xiav_subscription_invoice_owner_read on public.subscription_invoices;
create policy xiav_subscription_invoice_owner_read on public.subscription_invoices
for select to authenticated
using (exists (
  select 1 from public.organization_members m
  where m.organization_id = subscription_invoices.organization_id
    and m.user_id = (select auth.uid())
    and m.role in ('owner','admin')
));

alter table public.organization_plan_usage enable row level security;
revoke all on public.organization_plan_usage from anon, authenticated;
