-- XiAV Platform Intelligence: private telemetry for visitor, adoption, AI and reliability metrics.
-- Do not store IP addresses, prompts, chat responses, payment records, passwords or raw exception messages.

create table if not exists public.platform_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null check (event_name in (
    'page_view',
    'signup_started',
    'signup_completed',
    'login_completed',
    'business_created',
    'product_created',
    'order_created'
  )),
  visitor_id uuid,
  user_id uuid references auth.users(id) on delete set null,
  workspace_id uuid references public.organizations(id) on delete set null,
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  route text not null default '/' check (route ~ '^/' and char_length(route) <= 180),
  referrer_host text check (referrer_host is null or char_length(referrer_host) <= 180),
  created_at timestamptz not null default now()
);

create index if not exists platform_events_created_at_idx
  on public.platform_events (created_at desc);
create index if not exists platform_events_event_created_at_idx
  on public.platform_events (event_name, created_at desc);
create index if not exists platform_events_visitor_created_at_idx
  on public.platform_events (visitor_id, created_at desc)
  where visitor_id is not null;
create index if not exists platform_events_user_created_at_idx
  on public.platform_events (user_id, created_at desc)
  where user_id is not null;
create index if not exists platform_events_country_created_at_idx
  on public.platform_events (country_code, created_at desc)
  where country_code is not null;

comment on table public.platform_events is
  'Founder-only, privacy-minimised product analytics. Stores pseudonymous visitor IDs and country-level geolocation only.';

create table if not exists public.platform_ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  workspace_id uuid references public.organizations(id) on delete set null,
  provider text not null check (provider in ('groq', 'gateway', 'cloudflare', 'unknown')),
  model text not null check (char_length(model) <= 120),
  latency_ms integer not null check (latency_ms >= 0 and latency_ms <= 600000),
  succeeded boolean not null,
  failure_code text check (failure_code is null or char_length(failure_code) <= 100),
  voice_mode boolean not null default false,
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  created_at timestamptz not null default now()
);

create index if not exists platform_ai_requests_created_at_idx
  on public.platform_ai_requests (created_at desc);
create index if not exists platform_ai_requests_user_created_at_idx
  on public.platform_ai_requests (user_id, created_at desc)
  where user_id is not null;
create index if not exists platform_ai_requests_workspace_created_at_idx
  on public.platform_ai_requests (workspace_id, created_at desc)
  where workspace_id is not null;
create index if not exists platform_ai_requests_success_created_at_idx
  on public.platform_ai_requests (succeeded, created_at desc);

comment on table public.platform_ai_requests is
  'AI request performance metadata only. Never store prompts, completions, tool payloads or provider secrets.';

create table if not exists public.platform_error_events (
  id uuid primary key default gen_random_uuid(),
  fingerprint char(64) not null,
  source text not null check (source in ('server', 'client', 'ai')),
  route text not null default '/' check (route ~ '^/' and char_length(route) <= 180),
  error_name text not null check (char_length(error_name) <= 120),
  error_code text check (error_code is null or char_length(error_code) <= 100),
  status_code integer check (status_code is null or status_code between 100 and 599),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists platform_error_events_created_at_idx
  on public.platform_error_events (created_at desc);
create index if not exists platform_error_events_fingerprint_created_at_idx
  on public.platform_error_events (fingerprint, created_at desc);
create index if not exists platform_error_events_source_created_at_idx
  on public.platform_error_events (source, created_at desc);

comment on table public.platform_error_events is
  'Sanitised error fingerprints and route metadata. Does not store stack traces, request bodies, prompts or raw error messages.';

alter table public.platform_events enable row level security;
alter table public.platform_ai_requests enable row level security;
alter table public.platform_error_events enable row level security;

revoke all on table public.platform_events from public, anon, authenticated;
revoke all on table public.platform_ai_requests from public, anon, authenticated;
revoke all on table public.platform_error_events from public, anon, authenticated;

grant select, insert, update, delete on table public.platform_events to service_role;
grant select, insert, update, delete on table public.platform_ai_requests to service_role;
grant select, insert, update, delete on table public.platform_error_events to service_role;

-- Trigger-generated business activity is recorded without depending on client code.
-- Keep this helper in a non-exposed schema and callable only by PostgreSQL triggers.
create schema if not exists xiav_private;
revoke all on schema xiav_private from public, anon, authenticated;

create or replace function xiav_private.capture_platform_business_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_name text;
  v_workspace_id uuid;
  v_user_id uuid;
begin
  if tg_table_name = 'organizations' then
    v_event_name := 'business_created';
    v_workspace_id := new.id;
    v_user_id := new.created_by;
  elsif tg_table_name = 'products' then
    v_event_name := 'product_created';
    v_workspace_id := new.organization_id;
    v_user_id := auth.uid();
  elsif tg_table_name = 'orders' then
    v_event_name := 'order_created';
    v_workspace_id := new.organization_id;
    v_user_id := auth.uid();
  else
    return new;
  end if;

  insert into public.platform_events (
    event_name,
    user_id,
    workspace_id,
    route
  ) values (
    v_event_name,
    v_user_id,
    v_workspace_id,
    '/dashboard'
  );

  return new;
end;
$$;

revoke all on function xiav_private.capture_platform_business_activity() from public, anon, authenticated;

drop trigger if exists platform_activity_organization_created on public.organizations;
create trigger platform_activity_organization_created
after insert on public.organizations
for each row execute function xiav_private.capture_platform_business_activity();

drop trigger if exists platform_activity_product_created on public.products;
create trigger platform_activity_product_created
after insert on public.products
for each row execute function xiav_private.capture_platform_business_activity();

drop trigger if exists platform_activity_order_created on public.orders;
create trigger platform_activity_order_created
after insert on public.orders
for each row execute function xiav_private.capture_platform_business_activity();
