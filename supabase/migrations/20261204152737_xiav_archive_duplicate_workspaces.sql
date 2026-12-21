-- Archived business workspaces are preserved and hidden from active navigation.
alter table public.organizations
  add column if not exists is_archived boolean not null default false;

comment on column public.organizations.is_archived is
  'Soft-archive flag. Archived workspaces are preserved in the database and hidden from active XiAV workspace navigation.';

create index if not exists organizations_active_created_idx
  on public.organizations (created_at asc)
  where is_archived is false;
