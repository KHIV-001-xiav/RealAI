-- Voice-to-sale engine: one approved request creates an order, updates stock,
-- and records cash received in one transaction. Offline drafts are synced with
-- a stable request key so reconnect/retry cannot double-record a sale.

alter table public.cash_book_entries
  add column if not exists order_id uuid references public.orders (id) on delete set null;

create unique index if not exists cash_book_entries_order_id_uidx
  on public.cash_book_entries (order_id)
  where order_id is not null;

create or replace function public.record_voice_sale(
  p_organization_id uuid,
  p_request_key uuid,
  p_product_id uuid,
  p_quantity numeric,
  p_payment_status text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_currency char(3);
  v_archived boolean;
  v_product public.products%rowtype;
  v_on_hand numeric(14,3);
  v_order_id uuid;
  v_order_number text;
  v_total_amount numeric(14,2);
  v_existing public.orders%rowtype;
  v_existing_line record;
  v_cash_entry_exists boolean;
begin
  if v_user_id is null then
    raise exception 'Sign in before recording a sale.' using errcode = '28000';
  end if;
  if p_organization_id is null or p_request_key is null or p_product_id is null then
    raise exception 'The business, sale request and product are required.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000000000
     or round(p_quantity, 3) <> p_quantity then
    raise exception 'Sale quantity must be positive and use no more than three decimal places.' using errcode = '22023';
  end if;
  if p_payment_status is null or p_payment_status not in ('paid', 'unpaid') then
    raise exception 'Choose whether the customer paid or the sale is unpaid.' using errcode = '22023';
  end if;

  select om.role, org.default_currency, org.is_archived
    into v_role, v_currency, v_archived
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = p_organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager') then
    raise exception 'Only a business owner, admin or manager can approve a voice sale.' using errcode = '42501';
  end if;
  if v_archived is not false then
    raise exception 'This business workspace is unavailable or archived.' using errcode = '22023';
  end if;

  -- Serialise retries of the same client-generated request key.
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || p_request_key::text, 0));

  select * into v_existing
  from public.orders
  where organization_id = p_organization_id
    and request_key = p_request_key
  for update;

  if found then
    if v_existing.status <> 'confirmed' or v_existing.payment_status <> p_payment_status then
      raise exception 'This sale request key is already attached to a different or incomplete order.' using errcode = '23505';
    end if;

    select oi.product_id, oi.quantity
      into v_existing_line
    from public.order_items as oi
    where oi.organization_id = p_organization_id
      and oi.order_id = v_existing.id;

    if not found or v_existing_line.product_id <> p_product_id or v_existing_line.quantity <> p_quantity then
      raise exception 'This sale request was already used for different sale details.' using errcode = '23505';
    end if;

    select exists (
      select 1 from public.cash_book_entries as cbe
      where cbe.order_id = v_existing.id
    ) into v_cash_entry_exists;

    if (p_payment_status = 'paid' and not v_cash_entry_exists)
       or (p_payment_status = 'unpaid' and v_cash_entry_exists) then
      raise exception 'The existing sale has an incomplete cash-book link. Contact support before retrying.' using errcode = 'P0001';
    end if;

    return jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'status', v_existing.status,
      'payment_status', v_existing.payment_status,
      'total_amount', v_existing.total_amount,
      'currency', v_existing.currency,
      'already_recorded', true
    );
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
    and organization_id = p_organization_id
    and is_active = true
  for update;

  if not found then
    raise exception 'That product is not active in the selected business.' using errcode = '22023';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)
    into v_on_hand
  from public.stock_movements as sm
  where sm.organization_id = p_organization_id
    and sm.product_id = p_product_id;

  if v_on_hand < p_quantity then
    raise exception 'Not enough stock for %. On hand: %, needed: %.',
      v_product.name, v_on_hand, p_quantity
      using errcode = '22023';
  end if;

  v_total_amount := round(p_quantity * v_product.selling_price, 2);
  v_order_id := gen_random_uuid();
  v_order_number := 'ORD-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 10));

  insert into public.orders (
    id, organization_id, order_number, status, payment_status,
    currency, total_amount, notes, request_key
  )
  values (
    v_order_id, p_organization_id, v_order_number, 'confirmed', p_payment_status,
    v_currency, v_total_amount, 'Recorded through XiAV Voice-to-Sale.', p_request_key
  );

  insert into public.order_items (
    organization_id, order_id, product_id, product_name_snapshot, quantity, unit_price
  )
  values (
    p_organization_id, v_order_id, v_product.id, v_product.name, p_quantity, v_product.selling_price
  );

  insert into public.stock_movements (
    organization_id, product_id, order_id, movement_type, quantity_delta, note, recorded_by
  )
  values (
    p_organization_id, p_product_id, v_order_id, 'sale', -p_quantity,
    'Stock deducted when voice sale ' || v_order_number || ' was approved.', v_user_id
  );

  -- A paid sale is also cash-book income. Unpaid/credit sales remain orders
  -- and are not falsely represented as money already received.
  if p_payment_status = 'paid' then
    insert into public.cash_book_entries (
      organization_id, order_id, kind, amount, currency,
      description, category, recorded_by
    )
    values (
      p_organization_id, v_order_id, 'sale', v_total_amount, v_currency,
      left('Sale ' || v_order_number || ' — ' || v_product.name, 180),
      'product sale', v_user_id
    );
  end if;

  insert into public.audit_events (
    organization_id, actor_id, event_type, resource_type, resource_id, details
  )
  values (
    p_organization_id, v_user_id, 'sale.recorded', 'order', v_order_id,
    jsonb_build_object(
      'order_number', v_order_number,
      'product_id', p_product_id,
      'quantity', p_quantity,
      'payment_status', p_payment_status,
      'total_amount', v_total_amount,
      'currency', v_currency
    )
  );

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'status', 'confirmed',
    'payment_status', p_payment_status,
    'total_amount', v_total_amount,
    'currency', v_currency,
    'already_recorded', false
  );
end;
$function$;

revoke all on function public.record_voice_sale(uuid, uuid, uuid, numeric, text)
  from public, anon, authenticated;
grant execute on function public.record_voice_sale(uuid, uuid, uuid, numeric, text)
  to authenticated;
