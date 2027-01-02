-- Automated XiAV SaaS subscription collection through XiAV's own Flutterwave merchant account.
-- This is separate from tenant-owned payment_connections used for business customer sales.

create table if not exists public.xiav_subscription_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.subscription_invoices(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  provider text not null default 'flutterwave' check (provider = 'flutterwave'),
  merchant_reference text not null unique
    check (merchant_reference ~ '^[A-Za-z0-9_.:-]{1,50}$'),
  provider_transaction_id text,
  amount_ugx bigint not null check (amount_ugx > 0),
  currency char(3) not null default 'UGX' check (currency = 'UGX'),
  checkout_url text
    check (checkout_url is null or checkout_url like 'https://checkout.flutterwave.com/%'),
  status text not null default 'pending'
    check (status in ('pending','completed','failed','reversed','cancelled','under_review')),
  payment_method text check (payment_method is null or char_length(payment_method) <= 80),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint xiav_subscription_payment_attempt_invoice_amount check (amount_ugx > 0)
);

create unique index if not exists xiav_subscription_payment_attempt_one_pending_per_invoice
  on public.xiav_subscription_payment_attempts (invoice_id)
  where status = 'pending';

create unique index if not exists xiav_subscription_payment_attempt_provider_tx_unique
  on public.xiav_subscription_payment_attempts (provider, provider_transaction_id)
  where provider_transaction_id is not null;

create index if not exists xiav_subscription_payment_attempt_org_time_idx
  on public.xiav_subscription_payment_attempts (organization_id, created_at desc);

alter table public.xiav_subscription_payment_attempts enable row level security;
revoke all on table public.xiav_subscription_payment_attempts from public, anon, authenticated;
grant all on table public.xiav_subscription_payment_attempts to service_role;

create or replace function public.apply_xiav_subscription_flutterwave_payment(
  p_attempt_id uuid,
  p_merchant_reference text,
  p_transaction_id text,
  p_amount_ugx bigint,
  p_currency text,
  p_payment_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attempt public.xiav_subscription_payment_attempts%rowtype;
  v_invoice public.subscription_invoices%rowtype;
  v_subscription public.organization_subscriptions%rowtype;
  v_period_start date;
  v_period_end date;
begin
  if p_attempt_id is null
     or p_merchant_reference is null
     or p_merchant_reference !~ '^[A-Za-z0-9_.:-]{1,50}$'
     or p_transaction_id is null
     or p_transaction_id !~ '^([0-9]){1,24}$'
     or p_amount_ugx is null
     or p_amount_ugx <= 0
     or upper(coalesce(p_currency, '')) <> 'UGX' then
    raise exception 'The verified payment details are invalid.' using errcode = '22023';
  end if;

  select * into v_attempt
  from public.xiav_subscription_payment_attempts
  where id = p_attempt_id
  for update;

  if not found
     or v_attempt.provider <> 'flutterwave'
     or v_attempt.merchant_reference <> p_merchant_reference then
    raise exception 'The subscription payment attempt could not be matched.' using errcode = '22023';
  end if;

  if v_attempt.status = 'completed'
     and v_attempt.provider_transaction_id = p_transaction_id then
    return jsonb_build_object('ok', true, 'status', 'already_completed');
  end if;

  if v_attempt.status <> 'pending'
     and v_attempt.status <> 'under_review' then
    raise exception 'This subscription payment attempt is no longer payable.' using errcode = '22023';
  end if;

  if v_attempt.amount_ugx <> p_amount_ugx
     or v_attempt.currency <> upper(p_currency) then
    raise exception 'The verified payment amount or currency does not match the invoice.' using errcode = '22023';
  end if;

  select * into v_invoice
  from public.subscription_invoices
  where id = v_attempt.invoice_id
    and organization_id = v_attempt.organization_id
  for update;

  if not found or v_invoice.status not in ('issued','overdue') then
    raise exception 'This subscription invoice is not available for payment.' using errcode = '22023';
  end if;

  if v_invoice.amount_ugx <> p_amount_ugx
     or v_invoice.currency <> upper(p_currency) then
    raise exception 'The verified payment does not match the subscription invoice.' using errcode = '22023';
  end if;

  select * into v_subscription
  from public.organization_subscriptions
  where organization_id = v_invoice.organization_id
  for update;

  if not found then
    raise exception 'The workspace subscription record is missing.' using errcode = '23503';
  end if;

  v_period_start := current_date;
  if v_subscription.plan_id = v_invoice.plan_id
     and v_subscription.status = 'active'
     and v_subscription.current_period_end >= current_date then
    v_period_start := v_subscription.current_period_end + 1;
  end if;

  if v_invoice.billing_cycle = 'monthly' then
    v_period_end := (v_period_start + interval '1 month' - interval '1 day')::date;
  else
    v_period_end := (v_period_start + interval '1 year' - interval '1 day')::date;
  end if;

  update public.subscription_invoices
  set status = 'paid',
      payment_provider = 'flutterwave',
      payment_reference = p_transaction_id,
      payment_verified_at = now(),
      payment_verified_by = null,
      period_start = v_period_start,
      period_end = v_period_end,
      updated_at = now()
  where id = v_invoice.id;

  update public.organization_subscriptions
  set plan_id = v_invoice.plan_id,
      status = 'active',
      billing_cycle = v_invoice.billing_cycle,
      current_period_start = v_period_start,
      current_period_end = v_period_end,
      grace_period_ends_at = null,
      trial_ends_at = null,
      cancel_at_period_end = false,
      activated_at = now(),
      activated_by = null,
      updated_at = now()
  where organization_id = v_invoice.organization_id;

  if v_invoice.subscription_request_id is not null then
    update public.organization_subscription_requests
    set status = 'approved',
        reviewed_at = now()
    where id = v_invoice.subscription_request_id
      and status in ('pending','in_review');
  end if;

  update public.xiav_subscription_payment_attempts
  set status = 'completed',
      provider_transaction_id = p_transaction_id,
      payment_method = nullif(left(coalesce(p_payment_method, ''), 80), ''),
      paid_at = now(),
      updated_at = now()
  where id = v_attempt.id;

  return jsonb_build_object(
    'ok', true,
    'status', 'completed',
    'invoiceId', v_invoice.id,
    'invoiceNumber', v_invoice.invoice_number,
    'organizationId', v_invoice.organization_id,
    'planId', v_invoice.plan_id,
    'periodStart', v_period_start,
    'periodEnd', v_period_end
  );
end;
$function$;

revoke all on function public.apply_xiav_subscription_flutterwave_payment(uuid, text, text, bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.apply_xiav_subscription_flutterwave_payment(uuid, text, text, bigint, text, text)
  to service_role;
