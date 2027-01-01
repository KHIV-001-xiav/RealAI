-- Founder-only manual activation. These functions are executable by service_role only.
create or replace function public.activate_xiav_trial(
  p_request_id uuid,
  p_verified_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.organization_subscription_requests%rowtype;
  v_subscription public.organization_subscriptions%rowtype;
begin
  if not exists (
    select 1 from public.xiav_platform_admins a where a.user_id = p_verified_by
  ) then
    raise exception 'XiAV platform administrator verification failed.' using errcode = '42501';
  end if;

  select * into v_request
  from public.organization_subscription_requests
  where id = p_request_id
  for update;

  if not found or v_request.request_type <> 'trial'
     or v_request.plan_id <> 'pro'
     or v_request.status not in ('pending','in_review') then
    raise exception 'This Pro trial request is not eligible for activation.' using errcode = '22023';
  end if;

  select * into v_subscription
  from public.organization_subscriptions
  where organization_id = v_request.organization_id
  for update;

  if not found then
    raise exception 'The business subscription record is missing.' using errcode = '23503';
  end if;
  if v_subscription.trial_started_at is not null then
    raise exception 'This business has already used its Pro trial.' using errcode = '23505';
  end if;

  update public.organization_subscriptions
  set plan_id = 'pro',
      status = 'trialing',
      billing_cycle = null,
      current_period_start = null,
      current_period_end = null,
      grace_period_ends_at = null,
      trial_started_at = now(),
      trial_ends_at = now() + interval '30 days',
      cancel_at_period_end = false,
      activated_at = now(),
      activated_by = p_verified_by,
      updated_at = now()
  where organization_id = v_request.organization_id;

  update public.organization_subscription_requests
  set status = 'approved',
      reviewed_by = p_verified_by,
      reviewed_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'ok', true,
    'organizationId', v_request.organization_id,
    'planId', 'pro',
    'trialEndsAt', now() + interval '30 days'
  );
end;
$function$;

revoke all on function public.activate_xiav_trial(uuid, uuid) from public, anon, authenticated;
grant execute on function public.activate_xiav_trial(uuid, uuid) to service_role;

create or replace function public.activate_xiav_subscription_from_invoice(
  p_invoice_id uuid,
  p_payment_provider text,
  p_payment_reference text,
  p_verified_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invoice public.subscription_invoices%rowtype;
  v_period_end date;
begin
  if not exists (
    select 1 from public.xiav_platform_admins a where a.user_id = p_verified_by
  ) then
    raise exception 'XiAV platform administrator verification failed.' using errcode = '42501';
  end if;

  if p_payment_provider not in ('pesapal','flutterwave','bank','mobile_money','cash','other')
     or p_payment_reference is null
     or char_length(btrim(p_payment_reference)) < 2
     or char_length(p_payment_reference) > 160 then
    raise exception 'Enter a valid payment method and reference.' using errcode = '22023';
  end if;

  select * into v_invoice
  from public.subscription_invoices
  where id = p_invoice_id
  for update;

  if not found or v_invoice.status not in ('issued','overdue') then
    raise exception 'This invoice is not available for payment verification.' using errcode = '22023';
  end if;

  if v_invoice.billing_cycle = 'monthly' then
    v_period_end := (current_date + interval '1 month' - interval '1 day')::date;
  else
    v_period_end := (current_date + interval '1 year' - interval '1 day')::date;
  end if;

  update public.subscription_invoices
  set status = 'paid',
      payment_provider = p_payment_provider,
      payment_reference = btrim(p_payment_reference),
      payment_verified_at = now(),
      payment_verified_by = p_verified_by,
      period_start = current_date,
      period_end = v_period_end,
      updated_at = now()
  where id = v_invoice.id;

  update public.organization_subscriptions
  set plan_id = v_invoice.plan_id,
      status = 'active',
      billing_cycle = v_invoice.billing_cycle,
      current_period_start = current_date,
      current_period_end = v_period_end,
      grace_period_ends_at = null,
      trial_ends_at = null,
      cancel_at_period_end = false,
      activated_at = now(),
      activated_by = p_verified_by,
      updated_at = now()
  where organization_id = v_invoice.organization_id;

  if v_invoice.subscription_request_id is not null then
    update public.organization_subscription_requests
    set status = 'approved',
        reviewed_by = p_verified_by,
        reviewed_at = now()
    where id = v_invoice.subscription_request_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'invoiceNumber', v_invoice.invoice_number,
    'planId', v_invoice.plan_id,
    'periodStart', current_date,
    'periodEnd', v_period_end
  );
end;
$function$;

revoke all on function public.activate_xiav_subscription_from_invoice(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.activate_xiav_subscription_from_invoice(uuid, text, text, uuid) to service_role;
