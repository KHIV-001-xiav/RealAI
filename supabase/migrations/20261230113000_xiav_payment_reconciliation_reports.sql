-- Reported bank and mobile-money transactions for manual reconciliation.
-- These records are never provider-verified and never change order payment_status.

create table if not exists public.payment_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  provider text not null
    check (provider in ('mtn_momo', 'airtel_money', 'bank', 'cash', 'other')),
  provider_reference text
    check (provider_reference is null or char_length(btrim(provider_reference)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  transaction_at timestamptz not null,
  payer_label text check (payer_label is null or char_length(payer_label) <= 120),
  note text check (note is null or char_length(note) <= 280),
  source text not null default 'manual' check (source in ('manual', 'csv')),
  match_status text not null default 'reported'
    check (match_status in ('reported', 'matched')),
  matched_order_id uuid,
  reported_by uuid not null references auth.users (id) on delete restrict,
  matched_by uuid references auth.users (id) on delete restrict,
  matched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint payment_reports_order_same_workspace
    foreign key (organization_id, matched_order_id)
    references public.orders (organization_id, id)
    on delete restrict,
  constraint payment_reports_match_fields_consistent check (
    (match_status = 'reported' and matched_order_id is null and matched_by is null and matched_at is null)
    or
    (match_status = 'matched' and matched_order_id is not null and matched_by is not null and matched_at is not null)
  )
);

create index if not exists payment_reports_org_transaction_idx
  on public.payment_reports (organization_id, transaction_at desc, created_at desc);

create unique index if not exists payment_reports_reference_uidx
  on public.payment_reports (organization_id, provider, lower(btrim(provider_reference)))
  where provider_reference is not null;

create unique index if not exists payment_reports_one_per_order_uidx
  on public.payment_reports (organization_id, matched_order_id)
  where matched_order_id is not null;

comment on table public.payment_reports is
  'Business-reported bank/mobile-money/cash statement rows. A match links a report to an order but is not proof of settlement.';
comment on column public.payment_reports.match_status is
  'reported means unlinked; matched means manually linked to an order. Neither state means provider verified.';

alter table public.payment_reports enable row level security;

revoke all on public.payment_reports from public, anon, authenticated;
grant select, insert, update, delete on public.payment_reports to service_role;
