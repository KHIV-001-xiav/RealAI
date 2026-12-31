-- Ensure every Supabase Auth account has a matching application profile.
-- The auth.users trigger covers web, mobile, confirmation and OAuth sign-ups.
-- Existing profile rows are never modified; only missing rows are backfilled.

create or replace function private.create_profile_for_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), '')
    ),
    120
  );

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- The trigger is the only entry point. Keep the function inaccessible to
-- application roles and keep object resolution independent of caller search_path.
revoke all on function private.create_profile_for_new_auth_user()
  from public, anon, authenticated;

drop trigger if exists on_auth_user_created_create_profile on auth.users;
create trigger on_auth_user_created_create_profile
  after insert on auth.users
  for each row
  execute function private.create_profile_for_new_auth_user();

-- Repair accounts created before the trigger was installed. This is additive:
-- existing profile preferences and display names are preserved byte-for-byte.
insert into public.profiles (id, display_name)
select
  u.id,
  left(
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
    ),
    120
  )
from auth.users as u
where not exists (
  select 1
  from public.profiles as p
  where p.id = u.id
)
on conflict (id) do nothing;
