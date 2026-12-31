-- Allow multiple traceable payment receipts and refunds for one order.
-- Each manual movement is an explicit business attestation; provider-verified
-- receipts continue to be created only by the server-side provider verifier.

alter table public.cash_book_entries
  add column if not exists request_key uuid,
  add column if not exists recorded_source text not null default 'business_recorded',
  add column if not exists payment_method text,
  add column if not exists payment_reference text;

alter table public.cash_book_entries
  drop constraint if exists cash_book_entries_recorded_source_check;
alter table public.cash_book_entries
  add constraint cash_book_entries_recorded_source_check
  check (recorded_source in ('business_recorded', 'business_confirmed', 'provider_verified'));

alter table public.cash_book_entries
  drop constraint if exists cash_book_entries_payment_reference_length_check;
alter table public.cash_book_entries
  add constraint cash_book_entries_payment_reference_length_check
  check (payment_reference is null or char_length(payment_reference) <= 120);

-- Backfill the provenance of receipts written by the previous payment release.
update public.cash_book_entries
set recorded_source = case
  when payment_attempt_id is not null then 'provider_verified'
  when category = 'Manual order payment' then 'business_confirmed'
  else recorded_source
end
where recorded_source = 'business_recorded'
  and (payment_attempt_id is not null or category = 'Manual order payment');

-- A request key makes manual retries safe. Provider rows use payment_attempt_id
-- as their idempotency key and retain their separate unique index.
create unique index if not exists cash_book_entries_request_key_uidx
  on public.cash_book_entries (request_key)
  where request_key is not null;

-- A bank or mobile-money transaction reference must not be reused for a
-- second manual ledger entry within the same business.
create unique index if not exists cash_book_entries_manual_payment_reference_uidx
  on public.cash_book_entries (
    organization_id,
    payment_method,
    lower(payment_reference)
  )
  where recorded_source = 'business_confirmed'
    and payment_method in ('mobile_money', 'bank_transfer')
    and payment_reference is not null;

-- An order may now have multiple active receipts and multiple refund entries.
drop index if exists public.cash_book_entries_active_order_receipt_uidx;
create index if not exists cash_book_entries_order_ledger_idx
  on public.cash_book_entries (organization_id, order_id, created_at desc)
  where order_id is not null;

-- Distinguish a partially-refunded order from an order that has never been paid.
alter table public.orders
  drop constraint if exists orders_payment_status_check;
alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in (
    'unpaid',
    'partially_paid',
    'paid',
    'partially_refunded',
    'refunded',
    'under_review'
  ));

create or replace function public.record_order_cash_movement(
  p_order_id uuid,
  p_movement text,
  p_amount numeric,
  p_payment_method text,
  p_payment_reference text,
  p_request_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
  v_existing public.cash_book_entries%rowtype;
  v_received numeric(14,2);
  v_refunded numeric(14,2);
  v_net_received numeric(14,2);
  v_outstanding numeric(14,2);
  v_refundable numeric(14,2);
  v_payment_status text;
  v_entry_id uuid;
  v_kind text;
  v_category text;
  v_description text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to record order money.'
      using errcode = '28000';
  end if;

  if p_movement is null or p_movement not in ('payment', 'refund') then
    raise exception 'Choose whether money was received or refunded.'
      using errcode = '22023';
  end if;

  if p_amount is null
     or p_amount <= 0
     or round(p_amount, 2) <> p_amount then
    raise exception 'Enter a positive amount with no more than two decimal places.'
      using errcode = '22023';
  end if;

  if p_payment_method is null or p_payment_method not in ('cash', 'mobile_money', 'bank_transfer', 'card', 'other') then
    raise exception 'Choose a valid payment method.'
      using errcode = '22023';
  end if;

  if p_request_key is null then
    raise exception 'A unique request key is required to prevent duplicate entries.'
      using errcode = '22023';
  end if;

  if p_payment_reference is not null and char_length(btrim(p_payment_reference)) > 120 then
    raise exception 'The payment reference is too long.'
      using errcode = '22023';
  end if;

  if p_payment_method in ('mobile_money', 'bank_transfer')
     and nullif(btrim(coalesce(p_payment_reference, '')), '') is null then
    raise exception 'Enter the transaction reference for mobile money or a bank transfer.'
      using errcode = '22023';
  end if;

  select *
    into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'That order could not be found.'
      using errcode = 'P0002';
  end if;

  select om.role, org.is_archived
    into v_role, v_archived
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = v_order.organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to record money for this order.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if p_payment_method in ('mobile_money', 'bank_transfer')
     and exists (
       select 1
       from public.cash_book_entries cbe
       where cbe.organization_id = v_order.organization_id
         and cbe.recorded_source = 'business_confirmed'
         and cbe.payment_method = p_payment_method
         and lower(cbe.payment_reference) = lower(btrim(p_payment_reference))
     )
     and not exists (
       select 1
       from public.cash_book_entries cbe
       where cbe.request_key = p_request_key
         and cbe.payment_reference = btrim(p_payment_reference)
     ) then
    raise exception 'This transaction reference is already recorded in this business.'
      using errcode = '23505';
  end if;

  if v_order.status not in ('confirmed', 'processing', 'fulfilled')
     or v_order.total_amount <= 0 then
    raise exception 'Only a confirmed order with a positive total can receive a payment or refund.'
      using errcode = '22023';
  end if;

  if v_order.payment_status = 'under_review' then
    raise exception 'This order has a payment under review. Resolve it before recording another movement.'
      using errcode = '22023';
  end if;

  select *
    into v_existing
  from public.cash_book_entries
  where request_key = p_request_key
  for update;

  if found then
    v_kind := case when p_movement = 'payment' then 'sale' else 'expense' end;
    v_category := case when p_movement = 'payment' then 'Customer payment' else 'Customer refund' end;
    if v_existing.order_id is distinct from v_order.id
       or v_existing.organization_id is distinct from v_order.organization_id
       or v_existing.kind <> v_kind
       or v_existing.category is distinct from v_category
       or round(v_existing.amount, 2) <> round(p_amount, 2)
       or v_existing.currency <> v_order.currency
       or v_existing.payment_method is distinct from p_payment_method
       or v_existing.payment_reference is distinct from nullif(btrim(coalesce(p_payment_reference, '')), '') then
      raise exception 'This request key was already used for a different payment movement.'
        using errcode = '23505';
    end if;

    v_entry_id := v_existing.id;
  else
    select
      coalesce(sum(amount) filter (
        where kind = 'sale' and receipt_status = 'recorded'
      ), 0)::numeric(14,2),
      coalesce(sum(amount) filter (
        where kind = 'expense' and category = 'Customer refund' and receipt_status = 'recorded'
      ), 0)::numeric(14,2)
      into v_received, v_refunded
    from public.cash_book_entries
    where organization_id = v_order.organization_id
      and order_id = v_order.id;

    v_net_received := greatest(v_received - v_refunded, 0);
    v_outstanding := greatest(round(v_order.total_amount - v_net_received, 2), 0);
    v_refundable := greatest(round(v_received - v_refunded, 2), 0);

    if p_movement = 'payment' then
      if exists (
        select 1
        from public.payment_attempts pa
        where pa.order_id = v_order.id
          and pa.organization_id = v_order.organization_id
          and pa.status in ('created', 'pending', 'under_review')
      ) then
        raise exception 'A gateway payment is still pending or under review. Resolve it before recording an offline payment.'
          using errcode = '22023';
      end if;

      if p_amount > v_outstanding then
        raise exception 'This payment is greater than the outstanding balance of % %.',
          v_order.currency, to_char(v_outstanding, 'FM999999999999990.00')
          using errcode = '22023';
      end if;

      v_kind := 'sale';
      v_category := 'Customer payment';
      v_description := left(
        case when v_net_received > 0 then 'Additional payment received for '
             else 'Payment received for ' end || v_order.order_number,
        180
      );
    else
      if p_amount > v_refundable then
        raise exception 'This refund is greater than the amount still received for this order.'
          using errcode = '22023';
      end if;

      v_kind := 'expense';
      v_category := 'Customer refund';
      v_description := left('Refund paid to customer for ' || v_order.order_number, 180);
    end if;

    insert into public.cash_book_entries (
      organization_id,
      order_id,
      kind,
      amount,
      currency,
      description,
      category,
      recorded_by,
      receipt_status,
      request_key,
      recorded_source,
      payment_method,
      payment_reference
    )
    values (
      v_order.organization_id,
      v_order.id,
      v_kind,
      p_amount,
      v_order.currency,
      v_description,
      v_category,
      v_user_id,
      'recorded',
      p_request_key,
      'business_confirmed',
      p_payment_method,
      nullif(btrim(coalesce(p_payment_reference, '')), '')
    )
    returning id into v_entry_id;

    select
      coalesce(sum(amount) filter (
        where kind = 'sale' and receipt_status = 'recorded'
      ), 0)::numeric(14,2),
      coalesce(sum(amount) filter (
        where kind = 'expense' and category = 'Customer refund' and receipt_status = 'recorded'
      ), 0)::numeric(14,2)
      into v_received, v_refunded
    from public.cash_book_entries
    where organization_id = v_order.organization_id
      and order_id = v_order.id;

    v_net_received := greatest(v_received - v_refunded, 0);
    if v_received > 0 and v_refunded >= v_received then
      v_payment_status := 'refunded';
    elsif v_net_received >= v_order.total_amount then
      v_payment_status := 'paid';
    elsif v_refunded > 0 then
      v_payment_status := 'partially_refunded';
    elsif v_net_received > 0 then
      v_payment_status := 'partially_paid';
    else
      v_payment_status := 'unpaid';
    end if;

    update public.orders
      set payment_status = v_payment_status,
          updated_at = now()
    where id = v_order.id
      and organization_id = v_order.organization_id;

    insert into public.audit_events (
      organization_id, actor_id, event_type, resource_type, resource_id, details
    )
    values (
      v_order.organization_id,
      v_user_id,
      case when p_movement = 'payment' then 'order.payment_received' else 'order.payment_refunded' end,
      'order',
      v_order.id,
      jsonb_build_object(
        'order_number', v_order.order_number,
        'movement', p_movement,
        'amount', p_amount,
        'currency', v_order.currency,
        'payment_method', p_payment_method,
        'payment_reference', nullif(btrim(coalesce(p_payment_reference, '')), ''),
        'payment_status', v_payment_status
      )
    );
  end if;

  select
    coalesce(sum(amount) filter (
      where kind = 'sale' and receipt_status = 'recorded'
    ), 0)::numeric(14,2),
    coalesce(sum(amount) filter (
      where kind = 'expense' and category = 'Customer refund' and receipt_status = 'recorded'
    ), 0)::numeric(14,2)
    into v_received, v_refunded
  from public.cash_book_entries
  where organization_id = v_order.organization_id
    and order_id = v_order.id;

  v_net_received := greatest(v_received - v_refunded, 0);
  v_outstanding := greatest(round(v_order.total_amount - v_net_received, 2), 0);
  v_refundable := greatest(round(v_received - v_refunded, 2), 0);

  select payment_status into v_payment_status
  from public.orders
  where id = v_order.id and organization_id = v_order.organization_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'entry_id', v_entry_id,
    'movement', p_movement,
    'amount', p_amount,
    'currency', v_order.currency,
    'payment_status', v_payment_status,
    'received_total', v_received,
    'refunded_total', v_refunded,
    'net_received', v_net_received,
    'outstanding_amount', v_outstanding,
    'refundable_amount', v_refundable,
    'idempotent', v_existing.id is not null
  );
end;
$function$;

revoke all on function public.record_order_cash_movement(uuid, text, numeric, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.record_order_cash_movement(uuid, text, numeric, text, text, uuid)
  to authenticated;

-- Keep the legacy full-payment action working by collecting only the remaining
-- balance. It can no longer overwrite a partial receipt or double-record a full one.
create or replace function public.record_order_payment(
  p_order_id uuid,
  p_payment_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_order public.orders%rowtype;
  v_role text;
  v_archived boolean;
  v_received numeric(14,2);
  v_refunded numeric(14,2);
  v_remaining numeric(14,2);
  v_receipt_source text;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to record a payment.'
      using errcode = '28000';
  end if;

  if p_payment_status is null or p_payment_status not in ('unpaid', 'paid', 'under_review') then
    raise exception 'Use an amount-based payment or refund entry for partial payments and refunds.'
      using errcode = '22023';
  end if;

  select *
    into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'That order could not be found in your workspaces.'
      using errcode = '22023';
  end if;

  select om.role, org.is_archived
    into v_role, v_archived
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = v_order.organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to record payment in this workspace.'
      using errcode = '42501';
  end if;

  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.'
      using errcode = '22023';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'A cancelled order cannot receive a payment update.'
      using errcode = '22023';
  end if;

  if p_payment_status = 'paid' then
    if v_order.status not in ('confirmed', 'processing', 'fulfilled')
       or v_order.total_amount <= 0 then
      raise exception 'Only a confirmed order with a positive total can be marked paid.'
        using errcode = '22023';
    end if;

    if v_order.payment_status = 'under_review'
       or exists (
         select 1
         from public.payment_attempts pa
         where pa.order_id = v_order.id
           and pa.organization_id = v_order.organization_id
           and pa.status in ('created', 'pending', 'under_review')
       ) then
      raise exception 'A gateway payment is pending or under review. Resolve it before recording an offline payment.'
        using errcode = '22023';
    end if;

    select
      coalesce(sum(amount) filter (
        where kind = 'sale' and receipt_status = 'recorded'
      ), 0)::numeric(14,2),
      coalesce(sum(amount) filter (
        where kind = 'expense' and category = 'Customer refund' and receipt_status = 'recorded'
      ), 0)::numeric(14,2)
      into v_received, v_refunded
    from public.cash_book_entries
    where organization_id = v_order.organization_id
      and order_id = v_order.id;

    v_remaining := greatest(round(v_order.total_amount - (v_received - v_refunded), 2), 0);
    if v_remaining <= 0 then
      select case
        when coalesce(bool_or(recorded_source = 'provider_verified'), false) then 'provider_verified'
        else 'business_confirmed'
      end
        into v_receipt_source
      from public.cash_book_entries
      where order_id = v_order.id
        and organization_id = v_order.organization_id
        and kind = 'sale'
        and receipt_status = 'recorded';

      return jsonb_build_object(
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'payment_status', v_order.payment_status,
        'receipt_recorded', true,
        'receipt_source', v_receipt_source,
        'idempotent', true
      );
    end if;

    v_result := public.record_order_cash_movement(
      v_order.id,
      'payment',
      v_remaining,
      'other',
      null,
      gen_random_uuid()
    );
    return v_result || jsonb_build_object(
      'receipt_recorded', true,
      'receipt_source', 'business_confirmed'
    );

  elsif p_payment_status = 'unpaid' then
    if v_order.payment_status in ('paid', 'partially_paid', 'partially_refunded', 'refunded', 'under_review')
       or exists (
         select 1
         from public.cash_book_entries cbe
         where cbe.order_id = v_order.id
       )
       or exists (
         select 1
         from public.payment_attempts pa
         where pa.order_id = v_order.id
           and pa.organization_id = v_order.organization_id
           and pa.status in ('completed', 'reversed', 'under_review', 'created', 'pending')
       ) then
      raise exception 'A payment movement or provider attempt already exists for this order. Do not reset it to unpaid; review the payment ledger.'
        using errcode = '22023';
    end if;

    update public.orders
      set payment_status = 'unpaid',
          updated_at = now()
    where id = v_order.id
      and organization_id = v_order.organization_id;
  else
    update public.orders
      set payment_status = 'under_review',
          updated_at = now()
    where id = v_order.id
      and organization_id = v_order.organization_id;
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_status', p_payment_status,
    'receipt_recorded', false
  );
end;
$function$;

revoke all on function public.record_order_payment(uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_order_payment(uuid, text)
  to authenticated;

-- Provider receipts retain their own identity and are labelled as verified.
create or replace function private.capture_verified_payment_cash_book()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.orders%rowtype;
  v_receipt public.cash_book_entries%rowtype;
begin
  if new.status = 'completed' and old.status is distinct from new.status then
    select *
      into v_order
    from public.orders
    where id = new.order_id
      and organization_id = new.organization_id
    for update;

    if not found then
      raise exception 'The verified payment order could not be found.'
        using errcode = 'P0002';
    end if;

    if v_order.status not in ('confirmed', 'processing', 'fulfilled')
       or v_order.total_amount <= 0
       or round(v_order.total_amount, 2) <> round(new.amount, 2)
       or v_order.currency <> new.currency
       or v_order.payment_status <> 'unpaid' then
      update public.orders
        set payment_status = 'under_review',
            updated_at = now()
      where id = v_order.id
        and organization_id = v_order.organization_id
        and payment_status <> 'under_review';

      insert into public.payment_events (
        payment_attempt_id, organization_id, event_type, status_code, details
      )
      values (
        new.id,
        new.organization_id,
        'payment.requires_review',
        new.provider_status_code,
        jsonb_build_object(
          'reason', 'verified_payment_order_state_conflict',
          'order_number', v_order.order_number,
          'merchant_reference', new.merchant_reference,
          'provider', new.provider
        )
      );

      insert into public.audit_events (
        organization_id, actor_id, event_type, resource_type, resource_id, details
      )
      values (
        new.organization_id,
        null,
        'payment.requires_review',
        'order',
        v_order.id,
        jsonb_build_object(
          'reason', 'verified_payment_order_state_conflict',
          'order_number', v_order.order_number,
          'merchant_reference', new.merchant_reference,
          'provider', new.provider
        )
      );

      return new;
    end if;

    select *
      into v_receipt
    from public.cash_book_entries
    where order_id = new.order_id
      and receipt_status = 'recorded'
    order by created_at desc
    limit 1
    for update;

    if found then
      if v_receipt.kind = 'sale'
         and round(v_receipt.amount, 2) = round(new.amount, 2)
         and v_receipt.currency = new.currency
         and v_receipt.payment_attempt_id = new.id then
        update public.orders
          set payment_status = 'paid',
              updated_at = now()
        where id = v_order.id
          and organization_id = v_order.organization_id
          and payment_status = 'unpaid';
      else
        update public.orders
          set payment_status = 'under_review',
              updated_at = now()
        where id = v_order.id
          and organization_id = v_order.organization_id;

        insert into public.payment_events (
          payment_attempt_id, organization_id, event_type, status_code, details
        )
        values (
          new.id,
          new.organization_id,
          'payment.requires_review',
          new.provider_status_code,
          jsonb_build_object(
            'reason', 'existing_order_receipt_conflict',
            'order_number', v_order.order_number,
            'merchant_reference', new.merchant_reference,
            'provider', new.provider,
            'existing_receipt_id', v_receipt.id
          )
        );

        insert into public.audit_events (
          organization_id, actor_id, event_type, resource_type, resource_id, details
        )
        values (
          new.organization_id,
          null,
          'payment.requires_review',
          'order',
          v_order.id,
          jsonb_build_object(
            'reason', 'existing_order_receipt_conflict',
            'order_number', v_order.order_number,
            'merchant_reference', new.merchant_reference,
            'provider', new.provider,
            'existing_receipt_id', v_receipt.id
          )
        );
      end if;
    else
      insert into public.cash_book_entries (
        organization_id,
        order_id,
        payment_attempt_id,
        kind,
        amount,
        currency,
        description,
        category,
        occurred_on,
        recorded_by,
        receipt_status,
        recorded_source,
        payment_method,
        payment_reference
      )
      values (
        new.organization_id,
        new.order_id,
        new.id,
        'sale',
        new.amount,
        new.currency,
        left('Verified ' || new.provider || ' payment for ' || v_order.order_number, 180),
        'Verified order payment',
        timezone('Africa/Kampala', coalesce(new.verified_at, now()))::date,
        new.created_by,
        'recorded',
        'provider_verified',
        new.payment_method,
        coalesce(new.confirmation_code, new.provider_tracking_id)
      );

      update public.orders
        set payment_status = 'paid',
            updated_at = now()
      where id = v_order.id
        and organization_id = v_order.organization_id
        and payment_status = 'unpaid';
    end if;

  elsif new.status = 'reversed' and old.status = 'completed' then
    update public.cash_book_entries
      set receipt_status = 'reversed'
    where payment_attempt_id = new.id
      and receipt_status = 'recorded';

    update public.orders
      set payment_status = 'under_review',
          updated_at = now()
    where id = new.order_id
      and organization_id = new.organization_id
      and payment_status in ('paid', 'partially_refunded', 'refunded');
  end if;

  return new;
end;
$function$;
