-- Store read-only, source-linked market intelligence briefs by business workspace.
create table if not exists public.market_intelligence_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete restrict,
  report_title text not null check (char_length(btrim(report_title)) between 1 and 160),
  market_focus text not null check (char_length(btrim(market_focus)) between 2 and 180),
  geography text not null check (char_length(btrim(geography)) between 2 and 120),
  report_content text not null check (char_length(report_content) between 1 and 12000),
  source_items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(source_items) = 'array' and jsonb_array_length(source_items) between 1 and 12),
  source_count integer not null check (source_count between 1 and 12),
  model text not null check (char_length(model) between 1 and 120),
  period_days smallint not null default 7 check (period_days = 7),
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint market_intelligence_report_source_count_matches
    check (source_count = jsonb_array_length(source_items))
);

create index if not exists market_intelligence_reports_org_created_idx
  on public.market_intelligence_reports (organization_id, created_at desc);

alter table public.market_intelligence_reports enable row level security;

revoke all privileges on table public.market_intelligence_reports from public, anon, authenticated, service_role;
grant select, insert on table public.market_intelligence_reports to authenticated;

drop policy if exists market_intelligence_reports_select_member on public.market_intelligence_reports;
create policy market_intelligence_reports_select_member
  on public.market_intelligence_reports
  for select to authenticated
  using (
    exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = market_intelligence_reports.organization_id
        and om.user_id = (select auth.uid())
        and o.is_archived = false
    )
  );

drop policy if exists market_intelligence_reports_insert_manager on public.market_intelligence_reports;
create policy market_intelligence_reports_insert_manager
  on public.market_intelligence_reports
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = market_intelligence_reports.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager')
        and o.is_archived = false
    )
  );
