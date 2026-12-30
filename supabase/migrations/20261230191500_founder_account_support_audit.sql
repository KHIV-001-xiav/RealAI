-- Founder-only account support notes and immutable account action history.
-- These tables intentionally do not have foreign keys to auth.users so audit
-- history survives account deletion. Access is restricted to the server secret role.

create table if not exists public.founder_account_notes (
  id uuid primary key default gen_random_uuid(),
  account_user_id uuid not null,
  author_user_id uuid not null,
  note text not null check (char_length(btrim(note)) between 3 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists founder_account_notes_account_created_idx
  on public.founder_account_notes (account_user_id, created_at desc);

create table if not exists public.founder_account_actions (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null,
  target_user_id uuid not null,
  action text not null check (action in (
    'support_note_added',
    'sign_in_blocked',
    'sign_in_restored',
    'account_delete_requested'
  )),
  outcome text not null default 'pending' check (outcome in ('pending', 'completed', 'blocked', 'failed')),
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists founder_account_actions_target_created_idx
  on public.founder_account_actions (target_user_id, created_at desc);

alter table public.founder_account_notes enable row level security;
alter table public.founder_account_actions enable row level security;

revoke all on table public.founder_account_notes from public, anon, authenticated;
revoke all on table public.founder_account_actions from public, anon, authenticated;

grant select, insert on table public.founder_account_notes to service_role;
grant select, insert, update on table public.founder_account_actions to service_role;
