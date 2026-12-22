-- Durable, workspace-scoped drafts for the XiAV Marketing Agent.
-- Campaigns are drafts only; this schema does not grant publishing or scheduling.
create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid,
  product_name_snapshot text check (
    product_name_snapshot is null or char_length(product_name_snapshot) between 1 and 180
  ),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  platform text not null check (
    platform in ('Instagram', 'Facebook', 'WhatsApp Status', 'TikTok', 'YouTube Shorts', 'X')
  ),
  goal text not null check (char_length(goal) between 1 and 100),
  tone text not null check (char_length(tone) between 1 and 100),
  language text not null check (char_length(language) between 1 and 100),
  audience text check (audience is null or char_length(audience) <= 120),
  campaign_details text check (campaign_details is null or char_length(campaign_details) <= 240),
  call_to_action text check (call_to_action is null or char_length(call_to_action) <= 100),
  draft_content text check (draft_content is null or char_length(draft_content) between 1 and 12000),
  status text not null default 'draft' check (status in ('draft', 'archived')),
  created_by uuid not null references auth.users (id) on delete restrict,
  updated_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketing_campaigns_has_content
    check (draft_content is not null)
);

create index if not exists marketing_campaigns_org_updated_idx
  on public.marketing_campaigns (organization_id, updated_at desc);

create index if not exists marketing_campaigns_org_status_updated_idx
  on public.marketing_campaigns (organization_id, status, updated_at desc);

alter table public.marketing_campaigns enable row level security;

grant select, insert, update on public.marketing_campaigns to authenticated;

drop policy if exists marketing_campaigns_select_member on public.marketing_campaigns;
create policy marketing_campaigns_select_member
  on public.marketing_campaigns
  for select to authenticated
  using (
    exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = marketing_campaigns.organization_id
        and om.user_id = (select auth.uid())
        and o.is_archived = false
    )
  );

drop policy if exists marketing_campaigns_insert_staff on public.marketing_campaigns;
create policy marketing_campaigns_insert_staff
  on public.marketing_campaigns
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and updated_by = (select auth.uid())
    and exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = marketing_campaigns.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and o.is_archived = false
    )
  );

drop policy if exists marketing_campaigns_update_creator_or_manager on public.marketing_campaigns;
create policy marketing_campaigns_update_creator_or_manager
  on public.marketing_campaigns
  for update to authenticated
  using (
    exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = marketing_campaigns.organization_id
        and om.user_id = (select auth.uid())
        and o.is_archived = false
        and (
          marketing_campaigns.created_by = (select auth.uid())
          or om.role in ('owner', 'admin', 'manager')
        )
    )
  )
  with check (
    updated_by = (select auth.uid())
    and exists (
      select 1
      from public.organization_members om
      join public.organizations o on o.id = om.organization_id
      where om.organization_id = marketing_campaigns.organization_id
        and om.user_id = (select auth.uid())
        and o.is_archived = false
        and (
          marketing_campaigns.created_by = (select auth.uid())
          or om.role in ('owner', 'admin', 'manager')
        )
    )
  );

create or replace function public.guard_marketing_campaign_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.organization_id is distinct from old.organization_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Campaign ownership and creation details cannot be changed';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.guard_marketing_campaign_update() from public, anon, authenticated;

drop trigger if exists marketing_campaigns_guard_update on public.marketing_campaigns;
create trigger marketing_campaigns_guard_update
  before update on public.marketing_campaigns
  for each row execute function public.guard_marketing_campaign_update();
