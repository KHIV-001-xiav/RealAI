-- XiAV Video Studio: workspace-scoped editable projects and private media.
-- The marketing_campaigns table and its policies are created by the earlier
-- 20261222161518_xiav_marketing_campaign_library migration. Do not recreate them here.

create table if not exists public.marketing_video_projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  updated_by uuid null references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  platform text not null default 'Instagram'
    check (platform in ('Instagram','Facebook','WhatsApp Status','TikTok','YouTube Shorts','X')),
  aspect_ratio text not null default '9:16'
    check (aspect_ratio in ('9:16','16:9','1:1')),
  duration_seconds integer not null default 0
    check (duration_seconds between 0 and 900),
  edit_json jsonb not null check (jsonb_typeof(edit_json) = 'object'),
  status text not null default 'draft' check (status in ('draft','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_video_projects_org_updated_idx
  on public.marketing_video_projects (organization_id, updated_at desc);

alter table public.marketing_video_projects enable row level security;
grant select, insert, update on public.marketing_video_projects to authenticated;

drop policy if exists marketing_video_projects_select_member on public.marketing_video_projects;
create policy marketing_video_projects_select_member
on public.marketing_video_projects for select to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and o.is_archived = false
  )
);

drop policy if exists marketing_video_projects_insert_staff on public.marketing_video_projects;
create policy marketing_video_projects_insert_staff
on public.marketing_video_projects for insert to authenticated
with check (
  created_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
);

drop policy if exists marketing_video_projects_update_staff on public.marketing_video_projects;
create policy marketing_video_projects_update_staff
on public.marketing_video_projects for update to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
)
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
);

create or replace function public.guard_marketing_video_project_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.organization_id is distinct from old.organization_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Video project ownership and creation details cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.guard_marketing_video_project_update() from public, anon, authenticated;
drop trigger if exists marketing_video_projects_guard_update on public.marketing_video_projects;
create trigger marketing_video_projects_guard_update
  before update on public.marketing_video_projects
  for each row execute function public.guard_marketing_video_project_update();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'marketing-video-assets',
  'marketing-video-assets',
  false,
  52428800,
  array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4','audio/wav','audio/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists xiav_video_assets_select_workspace on storage.objects;
create policy xiav_video_assets_select_workspace
on storage.objects for select to authenticated
using (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and o.is_archived = false
  )
);

drop policy if exists xiav_video_assets_insert_staff on storage.objects;
create policy xiav_video_assets_insert_staff
on storage.objects for insert to authenticated
with check (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
);

drop policy if exists xiav_video_assets_update_staff on storage.objects;
create policy xiav_video_assets_update_staff
on storage.objects for update to authenticated
using (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
)
with check (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1
    from public.organization_members om
    join public.organizations o on o.id = om.organization_id
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
      and o.is_archived = false
  )
);
