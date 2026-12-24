-- Durable approval requests, tenant-scoped audit writes, and public product photos
-- for published storefronts. No existing business rows are rewritten.

create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  requested_by uuid not null references auth.users (id) on delete restrict,
  decided_by uuid references auth.users (id) on delete set null,
  action_type text not null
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
      'record_payment'
    )),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled', 'executed', 'failed')),
  title text not null check (char_length(title) between 1 and 180),
  explanation text not null check (char_length(explanation) between 1 and 2000),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  executed_at timestamptz
);

create index if not exists approval_requests_org_status_created_idx
  on public.approval_requests (organization_id, status, created_at desc);

alter table public.approval_requests enable row level security;

revoke all on table public.approval_requests from public, anon, authenticated;
grant select, insert on table public.approval_requests to authenticated;
grant update (status, decided_by, decided_at, executed_at, result) on public.approval_requests to authenticated;

drop policy if exists approval_requests_select_member on public.approval_requests;
create policy approval_requests_select_member on public.approval_requests
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = approval_requests.organization_id
        and om.user_id = (select auth.uid())
    )
  );

drop policy if exists approval_requests_insert_staff on public.approval_requests;
create policy approval_requests_insert_staff on public.approval_requests
  for insert to authenticated with check (
    requested_by = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1
      from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = approval_requests.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );

drop policy if exists approval_requests_update_member on public.approval_requests;
create policy approval_requests_update_member on public.approval_requests
  for update to authenticated
  using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = approval_requests.organization_id
        and om.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = approval_requests.organization_id
        and om.user_id = (select auth.uid())
        and (
          om.role in ('owner', 'admin', 'manager')
          or (
            approval_requests.requested_by = (select auth.uid())
            and approval_requests.status = 'cancelled'
          )
        )
    )
  );

grant insert (organization_id, actor_id, event_type, resource_type, resource_id, details)
  on public.audit_events to authenticated;

drop policy if exists audit_events_insert_member on public.audit_events;
create policy audit_events_insert_member on public.audit_events
  for insert to authenticated with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.organization_members as om
      where om.organization_id = audit_events.organization_id
        and om.user_id = (select auth.uid())
    )
  );

grant select (image_path) on table public.products to anon;
