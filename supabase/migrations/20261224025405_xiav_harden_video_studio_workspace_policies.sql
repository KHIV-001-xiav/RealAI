-- Tighten already-provisioned XiAV Video Studio access in every environment.
-- This is safe to run after either the original combined development migration
-- or the corrected video-only migration.

alter table public.marketing_video_projects enable row level security;
revoke delete on public.marketing_video_projects from authenticated;
grant select, insert, update on public.marketing_video_projects to authenticated;

drop policy if exists marketing_video_projects_delete_manager on public.marketing_video_projects;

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

drop policy if exists xiav_video_assets_delete_staff on storage.objects;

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
