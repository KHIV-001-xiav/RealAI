-- XiAV marketing campaign library and private video editing projects.
-- Applied to the isolated xiav-development Supabase project on 2026-12-22.

create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid null references public.products(id) on delete set null,
  product_name_snapshot text null,
  title text not null check (char_length(title) between 1 and 160),
  platform text not null check (platform = any (array['Instagram','Facebook','WhatsApp Status','TikTok','YouTube Shorts','X'])),
  goal text not null check (char_length(goal) between 1 and 100),
  tone text not null check (char_length(tone) between 1 and 100),
  language text not null check (char_length(language) between 1 and 100),
  audience text null,
  campaign_details text null,
  call_to_action text null,
  draft_content text not null check (char_length(draft_content) between 1 and 12000),
  status text not null default 'draft' check (status in ('draft','archived')),
  created_by uuid not null references auth.users(id) on delete cascade,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_campaigns_org_updated_idx
  on public.marketing_campaigns (organization_id, updated_at desc);

alter table public.marketing_campaigns enable row level security;
grant select, insert, update, delete on public.marketing_campaigns to authenticated;

create policy marketing_campaigns_select_member
on public.marketing_campaigns for select to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_campaigns.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy marketing_campaigns_insert_staff
on public.marketing_campaigns for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_campaigns.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy marketing_campaigns_update_staff
on public.marketing_campaigns for update to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_campaigns.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
)
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_campaigns.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy marketing_campaigns_delete_manager
on public.marketing_campaigns for delete to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_campaigns.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager')
  )
);

create table if not exists public.marketing_video_projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  updated_by uuid null references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  platform text not null default 'Instagram',
  aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16','16:9','1:1')),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 900),
  edit_json jsonb not null check (jsonb_typeof(edit_json) = 'object'),
  status text not null default 'draft' check (status in ('draft','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_video_projects_org_updated_idx
  on public.marketing_video_projects (organization_id, updated_at desc);

alter table public.marketing_video_projects enable row level security;
grant select, insert, update, delete on public.marketing_video_projects to authenticated;

create policy marketing_video_projects_select_member
on public.marketing_video_projects for select to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy marketing_video_projects_insert_staff
on public.marketing_video_projects for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy marketing_video_projects_update_staff
on public.marketing_video_projects for update to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
)
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy marketing_video_projects_delete_manager
on public.marketing_video_projects for delete to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = marketing_video_projects.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager')
  )
);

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

create policy xiav_video_assets_select_workspace
on storage.objects for select to authenticated
using (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1 from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
  )
);

create policy xiav_video_assets_insert_staff
on storage.objects for insert to authenticated
with check (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1 from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy xiav_video_assets_update_staff
on storage.objects for update to authenticated
using (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1 from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
)
with check (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1 from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner','admin','manager','staff')
  )
);

create policy xiav_video_assets_delete_staff
on storage.objects for delete to authenticated
using (
  bucket_id = 'marketing-video-assets'
  and exists (
    select 1 from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and (
        om.role in ('owner','admin','manager')
        or (om.role = 'staff' and owner_id = (select auth.uid()::text))
      )
  )
);
