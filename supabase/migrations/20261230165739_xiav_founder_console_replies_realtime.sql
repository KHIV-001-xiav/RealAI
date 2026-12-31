-- Outbound feedback replies are private audit records. They are accessible
-- only to the server-side platform service role, never directly from browsers.
create table if not exists public.site_feedback_replies (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.site_feedback(id) on delete cascade,
  replied_by uuid not null references auth.users(id) on delete restrict,
  recipient_email text not null,
  message text not null check (char_length(message) between 5 and 4000),
  sent_at timestamptz not null default now()
);

create index if not exists site_feedback_replies_feedback_id_sent_at_idx
  on public.site_feedback_replies (feedback_id, sent_at desc);

alter table public.site_feedback_replies enable row level security;
revoke all on table public.site_feedback_replies from public, anon, authenticated;
grant all on table public.site_feedback_replies to service_role;

-- Allow nominated, signed-in founders to receive safe INSERT notifications
-- through Supabase Realtime. RLS still controls which rows are visible.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'site_feedback'
  ) then
    alter publication supabase_realtime add table public.site_feedback;
  end if;
end
$$;
