-- Expand the existing merchant-owned payment ledger with Flutterwave.
-- Each workspace connects its own merchant account; XiAV does not pool funds.

alter table public.payment_connections
  drop constraint if exists payment_connections_provider_check;
alter table public.payment_connections
  add constraint payment_connections_provider_check
  check (provider in ('pesapal', 'flutterwave'));

alter table public.payment_attempts
  drop constraint if exists payment_attempts_provider_check;
alter table public.payment_attempts
  add constraint payment_attempts_provider_check
  check (provider in ('pesapal', 'flutterwave'));

alter table public.payment_connections
  alter column ipn_id drop not null;

alter table public.payment_connections
  add column if not exists webhook_secret_hash text;

alter table public.payment_connections
  drop constraint if exists payment_connections_webhook_secret_hash_check;
alter table public.payment_connections
  add constraint payment_connections_webhook_secret_hash_check
  check (
    webhook_secret_hash is null
    or webhook_secret_hash ~ '^[a-f0-9]{64}$'
  );

create or replace function public.apply_verified_flutterwave_payment(
  p_attempt_id uuid,
  p_merchant_reference text,
  p_transaction_id text,
  p_status_code integer,
  p_amount numeric,
  p_currency text,
  p_payment_method text,
  p_status_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_attempt public.payment_attempts%rowtype;
  v_order public.orders%rowtype;
  v_next_status text;
  v_event_type text;
  v_previous_status text;
  v_result_payment_status text;
begin
  if p_attempt_id is null
     or p_status_code is null
     or p_status_code not in (0, 1, 2, 3)
     or p_merchant_reference is null
     or p_transaction_id is null
     or p_transaction_id !~ '^[0-9]{1,24}$'
     or p_amount is null
     or p_currency is null then
    raise exception 'Verified Flutterwave payment fields are incomplete.' using errcode = '22023';
  end if;

  select * into v_attempt
  from public.payment_attempts
  where id = p_attempt_id
  for update;

  if not found
     or v_attempt.provider <> 'flutterwave'
     or v_attempt.merchant_reference <> p_merchant_reference
     or (v_attempt.provider_tracking_id is not null and v_attempt.provider_tracking_id <> p_transaction_id)
     or round(v_attempt.amount, 2) <> round(p_amount, 2)
     or v_attempt.currency <> upper(p_currency) then
    raise exception 'Verified Flutterwave details do not match the stored payment attempt.'
      using errcode = '22023';
  end if;

  select * into v_order
  from public.orders
  where id = v_attempt.order_id
    and organization_id = v_attempt.organization_id
  for update;

  if not found then
    raise exception 'The order for this payment could not be found.' using errcode = 'P0002';
  end if;

  v_previous_status := v_attempt.status;

  if v_attempt.status = 'reversed' or p_status_code = 3 then
    v_next_status := 'reversed';
  elsif p_status_code = 1 and (
    v_order.status = 'cancelled'
    or round(v_order.total_amount, 2) <> round(v_attempt.amount, 2)
    or v_order.currency <> v_attempt.currency
    or (v_order.payment_status <> 'unpaid' and v_attempt.status <> 'completed')
  ) then
    v_next_status := 'under_review';
  elsif p_status_code = 1 then
    v_next_status := 'completed';
  elsif p_status_code = 2 then
    v_next_status := case when v_attempt.status = 'completed' then 'completed' else 'failed' end;
  else
    v_next_status := case
      when v_attempt.status in ('completed', 'failed', 'reversed', 'expired', 'under_review') then v_attempt.status
      else 'pending'
    end;
  end if;

  update public.payment_attempts
    set status = v_next_status,
        provider_tracking_id = coalesce(provider_tracking_id, p_transaction_id),
        provider_status_code = p_status_code,
        payment_method = coalesce(p_payment_method, payment_method),
        provider_status_description = left(coalesce(p_status_description, ''), 240),
        verified_at = now(),
        updated_at = now()
  where id = v_attempt.id;

  if v_next_status = 'completed' then
    update public.orders
      set payment_status = 'paid',
          updated_at = now()
    where id = v_order.id
      and organization_id = v_order.organization_id
      and status <> 'cancelled'
      and payment_status = 'unpaid';

    select payment_status into v_result_payment_status
    from public.orders
    where id = v_order.id and organization_id = v_order.organization_id;
    v_event_type := 'payment.completed';
  elsif v_next_status in ('reversed', 'under_review') then
    update public.orders
      set payment_status = 'under_review',
          updated_at = now()
    where id = v_order.id and organization_id = v_order.organization_id;

    select payment_status into v_result_payment_status
    from public.orders
    where id = v_order.id and organization_id = v_order.organization_id;
    v_event_type := 'payment.requires_review';
  elsif v_next_status = 'failed' then
    v_result_payment_status := v_order.payment_status;
    v_event_type := 'payment.failed';
  else
    v_result_payment_status := v_order.payment_status;
    v_event_type := 'payment.pending';
  end if;

  if v_next_status is distinct from v_previous_status then
    insert into public.payment_events (
      payment_attempt_id, organization_id, event_type, status_code, details
    )
    values (
      v_attempt.id,
      v_attempt.organization_id,
      case when v_event_type = 'payment.completed' then 'payment.completed'
           when v_event_type = 'payment.requires_review' then 'payment.requires_review'
           else v_event_type end,
      p_status_code,
      jsonb_build_object(
        'merchant_reference', p_merchant_reference,
        'provider', 'flutterwave',
        'payment_method', left(coalesce(p_payment_method, ''), 60),
        'status_description', left(coalesce(p_status_description, ''), 180),
        'transaction_id', p_transaction_id
      )
    );
  end if;

  if v_next_status is distinct from v_previous_status
     and v_event_type in ('payment.completed', 'payment.requires_review') then
    insert into public.audit_events (
      organization_id, actor_id, event_type, resource_type, resource_id, details
    )
    values (
      v_attempt.organization_id,
      null,
      v_event_type,
      'order',
      v_order.id,
      jsonb_build_object(
        'order_number', v_order.order_number,
        'provider', 'flutterwave',
        'merchant_reference', p_merchant_reference,
        'transaction_id', p_transaction_id,
        'status', v_next_status
      )
    );
  end if;

  return jsonb_build_object(
    'payment_attempt_id', v_attempt.id,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_next_status,
    'payment_status', coalesce(v_result_payment_status, v_order.payment_status)
  );
end;
$function$;

revoke all on function public.apply_verified_flutterwave_payment(
  uuid, text, text, integer, numeric, text, text, text
) from public, anon, authenticated;
grant execute on function public.apply_verified_flutterwave_payment(
  uuid, text, text, integer, numeric, text, text, text
) to service_role;
