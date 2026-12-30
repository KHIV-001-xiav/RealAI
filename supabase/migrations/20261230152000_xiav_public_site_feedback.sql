-- Public visitors may submit feedback, but only the nominated XiAV
-- platform administrators can read it or change its triage status.
create table if not exists public.xiav_platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.site_feedback (
  id uuid primary key default gen_random_uuid(),
  category text not null
    check (category in ('idea', 'bug', 'question', 'other')),
  rating smallint
    check (rating is null or rating between 1 and 5),
  message text not null
    check (char_length(message) between 20 and 3000),
  display_name text
    check (display_name is null or char_length(display_name) <= 80),
  contact_email text
    check (
      contact_email is null
      or (
        char_length(contact_email) between 3 and 254
        and contact_email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
      )
    ),
  page_path text not null default '/'
    check (
      char_length(page_path) between 1 and 300
      and left(page_path, 2) <> '//'
      and page_path ~ '^/[A-Za-z0-9_./?&=%#-]*
    ),
  locale text not null default 'en'
    check (locale in ('en', 'lg', 'sw')),
  status text not null default 'new'
    check (status in ('new', 'reviewing', 'planned', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists site_feedback_created_at_idx
  on public.site_feedback (created_at desc);
create index if not exists site_feedback_status_created_at_idx
  on public.site_feedback (status, created_at desc);

alter table public.xiav_platform_admins enable row level security;
alter table public.site_feedback enable row level security;

revoke all on table public.xiav_platform_admins, public.site_feedback
  from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

-- Two existing founder-owned sign-ins for XiAV.
insert into public.xiav_platform_admins (user_id)
select id
from auth.users
where id in (
  '9f4a566f-d8b8-43a8-9b84-3e33632f9da8',
  'df4269a2-9e84-4147-8447-95842f23dd5c'
)
on conflict (user_id) do nothing;

-- A visitor can submit only the form's data. They cannot read submissions,
-- set triage state, alter timestamps or delete records.
grant insert (
  category, rating, message, display_name, contact_email, page_path, locale
) on public.site_feedback to anon, authenticated;

create policy site_feedback_insert_visitor
  on public.site_feedback for insert
  to anon, authenticated
  with check (
    category in ('idea', 'bug', 'question', 'other')
    and char_length(message) between 20 and 3000
    and (rating is null or rating between 1 and 5)
    and (display_name is null or char_length(display_name) <= 80)
    and (
      contact_email is null
      or (
        char_length(contact_email) between 3 and 254
        and contact_email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
      )
    )
    and page_path ~ '^/(?!/)[A-Za-z0-9_./?&=%#-]*$'
    and locale in ('en', 'lg', 'sw')
  );

-- Platform admins can discover only their own admin membership.
grant select on public.xiav_platform_admins to authenticated;
create policy xiav_platform_admins_select_self
  on public.xiav_platform_admins for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Feedback read/write access is restricted to platform admins. There is no
-- DELETE grant or policy, preserving an audit trail of visitor feedback.
grant select on public.site_feedback to authenticated;
grant update (status) on public.site_feedback to authenticated;

create policy site_feedback_select_platform_admin
  on public.site_feedback for select
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );

create policy site_feedback_update_platform_admin
  on public.site_feedback for update
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  )
  with check (
    status in ('new', 'reviewing', 'planned', 'resolved')
    and exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );

    ),
  locale text not null default 'en'
    check (locale in ('en', 'lg', 'sw')),
  status text not null default 'new'
    check (status in ('new', 'reviewing', 'planned', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists site_feedback_created_at_idx
  on public.site_feedback (created_at desc);
create index if not exists site_feedback_status_created_at_idx
  on public.site_feedback (status, created_at desc);

alter table public.xiav_platform_admins enable row level security;
alter table public.site_feedback enable row level security;

revoke all on table public.xiav_platform_admins, public.site_feedback
  from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

-- Two existing founder-owned sign-ins for XiAV.
insert into public.xiav_platform_admins (user_id)
values
  ('9f4a566f-d8b8-43a8-9b84-3e33632f9da8'),
  ('df4269a2-9e84-4147-8447-95842f23dd5c')
on conflict (user_id) do nothing;

-- A visitor can submit only the form's data. They cannot read submissions,
-- set triage state, alter timestamps or delete records.
grant insert (
  category, rating, message, display_name, contact_email, page_path, locale
) on public.site_feedback to anon, authenticated;

create policy site_feedback_insert_visitor
  on public.site_feedback for insert
  to anon, authenticated
  with check (
    category in ('idea', 'bug', 'question', 'other')
    and char_length(message) between 20 and 3000
    and (rating is null or rating between 1 and 5)
    and (display_name is null or char_length(display_name) <= 80)
    and (
      contact_email is null
      or (
        char_length(contact_email) between 3 and 254
        and contact_email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
      )
    )
    and left(page_path, 2) <> '//'
      and page_path ~ '^/[A-Za-z0-9_./?&=%#-]*
    and locale in ('en', 'lg', 'sw')
  );

-- Platform admins can discover only their own admin membership.
grant select on public.xiav_platform_admins to authenticated;
create policy xiav_platform_admins_select_self
  on public.xiav_platform_admins for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Feedback read/write access is restricted to platform admins. There is no
-- DELETE grant or policy, preserving an audit trail of visitor feedback.
grant select on public.site_feedback to authenticated;
grant update (status) on public.site_feedback to authenticated;

create policy site_feedback_select_platform_admin
  on public.site_feedback for select
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );

create policy site_feedback_update_platform_admin
  on public.site_feedback for update
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  )
  with check (
    status in ('new', 'reviewing', 'planned', 'resolved')
    and exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );

    and locale in ('en', 'lg', 'sw')
  );

-- Platform admins can discover only their own admin membership.
grant select on public.xiav_platform_admins to authenticated;
create policy xiav_platform_admins_select_self
  on public.xiav_platform_admins for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Feedback read/write access is restricted to platform admins. There is no
-- DELETE grant or policy, preserving an audit trail of visitor feedback.
grant select on public.site_feedback to authenticated;
grant update (status) on public.site_feedback to authenticated;

create policy site_feedback_select_platform_admin
  on public.site_feedback for select
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );

create policy site_feedback_update_platform_admin
  on public.site_feedback for update
  to authenticated
  using (
    exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  )
  with check (
    status in ('new', 'reviewing', 'planned', 'resolved')
    and exists (
      select 1
      from public.xiav_platform_admins as admin
      where admin.user_id = (select auth.uid())
    )
  );
