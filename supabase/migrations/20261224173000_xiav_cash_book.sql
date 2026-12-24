-- Simple daily cash book for shop owners who do not keep formal books.
-- Confirmed orders stay in public.orders; this table stores extra walk-in sales
-- and expenses the owner records directly. No existing rows are rewritten.

create table if not exists public.cash_book_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('sale', 'expense')),
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  description text not null check (char_length(description) between 1 and 180),
  category text check (category is null or char_length(category) <= 80),
  occurred_on date not null default (timezone('Africa/Kampala', now()))::date,
  recorded_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists cash_book_entries_org_day_idx
  on public.cash_book_entries (organization_id, occurred_on desc, created_at desc);

alter table public.cash_book_entries enable row level security;

revoke all on table public.cash_book_entries from public, anon, authenticated;
grant select, insert on table public.cash_book_entries to authenticated;

drop policy if exists cash_book_entries_select_member on public.cash_book_entries;
create policy cash_book_entries_select_member on public.cash_book_entries
  for select to authenticated using (
    exists (
      select 1 from public.organization_members as om
      where om.organization_id = cash_book_entries.organization_id
        and om.user_id = (select auth.uid())
    )
  );

drop policy if exists cash_book_entries_insert_staff on public.cash_book_entries;
create policy cash_book_entries_insert_staff on public.cash_book_entries
  for insert to authenticated with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1
      from public.organization_members as om
      join public.organizations as org on org.id = om.organization_id
      where om.organization_id = cash_book_entries.organization_id
        and om.user_id = (select auth.uid())
        and om.role in ('owner', 'admin', 'manager', 'staff')
        and org.is_archived = false
    )
  );
