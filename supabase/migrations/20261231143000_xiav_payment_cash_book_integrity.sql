-- Make full payment receipts traceable, idempotent and safe to reverse.
-- Manual receipts are explicit business attestations. Gateway receipts are written
-- only when a server-side provider verifier moves an attempt to completed.

alter table public.cash_book_entries
  add column if not exists receipt_status text not null default 'recorded';

alter table public.cash_book_entries
  drop constraint if exists cash_book_entries_receipt_status_check;
alter table public.cash_book_entries
  add constraint cash_book_entries_receipt_status_check
  check (receipt_status in ('recorded', 'reversed'));

alter table public.cash_book_entries
  add column if not exists payment_attempt_id uuid
    references public.payment_attempts(id) on delete restrict;

create unique index if not exists cash_book_entries_payment_attempt_uidx
  on public.cash_book_entries (payment_attempt_id)
  where payment_attempt_id is not null;

-- Keep one active receipt per order while retaining reversed receipt history.
drop index if exists public.cash_book_entries_order_id_uidx;
create unique index if not exists cash_book_entries_active_order_receipt_uidx
  on public.cash_book_entries (order_id)
  where order_id is not null and receipt_status = 'recorded';

-- Backfill previously provider-verified full payments. Do not infer payments
-- from reports, screenshots, customer messages or the order's paid flag alone.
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
  receipt_status
)
select distinct on (pa.order_id)
  pa.organization_id,
  pa.order_id,
  pa.id,
  'sale',
  pa.amount,
  pa.currency,
  left('Verified ' || pa.provider || ' payment for ' || o.order_number, 180),
  'Verified order payment',
  timezone('Africa/Kampala', coalesce(pa.verified_at, pa.updated_at, pa.created_at))::date,
  pa.created_by,
  'recorded'
from public.payment_attempts pa
join public.orders o
  on o.id = pa.order_id
 and o.organization_id = pa.organization_id
where pa.status = 'completed'
  and o.status in ('confirmed', 'processing', 'fulfilled')
  and o.payment_status = 'paid'
  and round(o.total_amount, 2) = round(pa.amount, 2)
  and o.currency = pa.currency
  and not exists (
    select 1
    from public.cash_book_entries existing
    where existing.order_id = pa.order_id
      and existing.receipt_status = 'recorded'
  )
order by pa.order_id, coalesce(pa.verified_at, pa.updated_at, pa.created_at) desc
on conflict (order_id)
  where order_id is not null and receipt_status = 'recorded'
do nothing;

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

    -- This is a second guard behind the provider verifiers. A conflict is
    -- preserved for review; it must never create a second receipt.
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
        receipt_status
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
        'recorded'
      );

      update public.orders
        set payment_status = 'paid',
            updated_at = now()
      where id = v_order.id
        and organization_id = v_order.organization_id
        and payment_status = 'unpaid';
    end if;

  elsif new.status = 'reversed' and old.status = 'completed' then
    -- Keep the audit trail, but stop counting a provider-reversed receipt as
    -- money received. The order remains under review until the business resolves it.
    update public.cash_book_entries
      set receipt_status = 'reversed'
    where payment_attempt_id = new.id
      and receipt_status = 'recorded';

    update public.orders
      set payment_status = 'under_review',
          updated_at = now()
    where id = new.order_id
      and organization_id = new.organization_id
      and payment_status = 'paid';
  end if;

  return new;
end;
$function$;

drop trigger if exists payment_attempts_capture_cash_book on public.payment_attempts;
create trigger payment_attempts_capture_cash_book
  after update of status on public.payment_attempts
  for each row
  execute function private.capture_verified_payment_cash_book();

-- Manual confirmation records a full receipt in the ledger. Partial payments and
-- refunds are deliberately blocked until exact amount/refund records exist.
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
  v_receipt public.cash_book_entries%rowtype;
  v_receipt_source text := null;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to record a payment.'
      using errcode = '28000';
  end if;

  if p_payment_status not in ('unpaid', 'paid', 'under_review') then
    raise exception 'Only a full payment, unpaid status or review status can be recorded. Partial payments and refunds are not supported yet.'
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

    if v_order.payment_status in ('partially_paid', 'refunded') then
      raise exception 'This order has a partial-payment or refund state that needs review before another receipt can be recorded.'
        using errcode = '22023';
    end if;

    if exists (
      select 1
      from public.payment_attempts pa
      where pa.order_id = v_order.id
        and pa.organization_id = v_order.organization_id
        and pa.status = 'under_review'
    ) then
      raise exception 'A provider payment for this order needs review. Resolve it before recording another receipt.'
        using errcode = '22023';
    end if;

    select *
      into v_receipt
    from public.cash_book_entries
    where order_id = v_order.id
      and receipt_status = 'recorded'
    order by created_at desc
    limit 1
    for update;

    if found then
      v_receipt_source := case
        when v_receipt.payment_attempt_id is not null then 'provider_verified'
        else 'business_confirmed'
      end;
      if v_receipt.kind <> 'sale'
         or round(v_receipt.amount, 2) <> round(v_order.total_amount, 2)
         or v_receipt.currency <> v_order.currency then
        raise exception 'An existing receipt does not match this order. The order needs review; no second receipt was added.'
          using errcode = '22023';
      end if;
    else
      v_receipt_source := 'business_confirmed';
      if exists (
        select 1
        from public.payment_attempts pa
        where pa.order_id = v_order.id
          and pa.organization_id = v_order.organization_id
          and pa.status = 'completed'
      ) then
        raise exception 'A provider-verified payment already exists for this order. Reload the payment record and review it before recording another receipt.'
          using errcode = '22023';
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
        receipt_status
      )
      values (
        v_order.organization_id,
        v_order.id,
        'sale',
        v_order.total_amount,
        v_order.currency,
        left('Full payment manually confirmed for ' || v_order.order_number, 180),
        'Manual order payment',
        v_user_id,
        'recorded'
      );
    end if;

    update public.orders
      set payment_status = 'paid',
          updated_at = now()
    where id = v_order.id
      and organization_id = v_order.organization_id;

  elsif p_payment_status = 'unpaid' then
    if v_order.payment_status = 'paid'
       or exists (
         select 1
         from public.cash_book_entries cbe
         where cbe.order_id = v_order.id
           and cbe.receipt_status = 'recorded'
       )
       or exists (
         select 1
         from public.payment_attempts pa
         where pa.order_id = v_order.id
           and pa.organization_id = v_order.organization_id
           and pa.status in ('completed', 'under_review')
       ) then
      raise exception 'A receipt or provider payment already exists for this order. Do not reset it to unpaid; review the payment record.'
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
    'receipt_recorded', p_payment_status = 'paid',
    'receipt_source', v_receipt_source
  );
end;
$function$;

revoke all on function public.record_order_payment(uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_order_payment(uuid, text)
  to authenticated;

-- Prevent authenticated clients from bypassing the checked RPC with a direct
-- PostgREST update. Other legitimate order updates keep their existing grants.
revoke update (payment_status) on table public.orders from authenticated;
