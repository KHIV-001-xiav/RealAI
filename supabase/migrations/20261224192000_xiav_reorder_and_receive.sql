-- Draft purchase orders when stock is low, receive goods, and record money out.
-- Approval is still required before a purchase order is sent.

create or replace function public.draft_low_stock_purchase_orders(p_organization_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_currency char(3);
  v_product record;
  v_on_hand numeric(14,3);
  v_supplier public.shop_suppliers%rowtype;
  v_qty numeric(14,3);
  v_po_id uuid;
  v_po_number text;
  v_drafted integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select om.role into v_role
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = p_organization_id
    and om.user_id = v_user_id
    and org.is_archived = false;

  if v_role is null or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You cannot draft supply orders for this business.' using errcode = '42501';
  end if;

  select default_currency into v_currency
  from public.organizations
  where id = p_organization_id;

  for v_product in
    select p.id, p.name, p.unit, p.reorder_level, p.reorder_quantity, p.preferred_supplier_id, p.cost_price
    from public.products as p
    where p.organization_id = p_organization_id
      and p.is_active = true
      and p.reorder_level > 0
      and p.preferred_supplier_id is not null
  loop
    select coalesce(sum(quantity_delta), 0) into v_on_hand
    from public.stock_movements
    where organization_id = p_organization_id
      and product_id = v_product.id;

    if v_on_hand > v_product.reorder_level then
      continue;
    end if;

    if exists (
      select 1 from public.purchase_orders as po
      where po.organization_id = p_organization_id
        and po.product_id = v_product.id
        and po.status in ('drafted', 'waiting_ok', 'approved', 'sent', 'accepted')
    ) then
      continue;
    end if;

    select * into v_supplier
    from public.shop_suppliers
    where id = v_product.preferred_supplier_id
      and organization_id = p_organization_id
      and is_active = true;

    if not found then
      continue;
    end if;

    v_qty := case
      when v_product.reorder_quantity > 0 then v_product.reorder_quantity
      else greatest(v_product.reorder_level, 1)
    end;

    v_po_number := 'PO-' || to_char(timezone('Africa/Kampala', now()), 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.purchase_orders (
      organization_id, supplier_id, product_id, po_number, status, quantity,
      unit_price, currency, product_name_snapshot, unit_snapshot, lead_time_days, created_by
    ) values (
      p_organization_id, v_supplier.id, v_product.id, v_po_number, 'waiting_ok', v_qty,
      coalesce(
        (select ps.usual_price from public.product_suppliers as ps
          where ps.product_id = v_product.id and ps.supplier_id = v_supplier.id),
        v_supplier.usual_price,
        v_product.cost_price
      ),
      coalesce(v_currency, 'UGX'),
      v_product.name,
      v_product.unit,
      v_supplier.lead_time_days,
      v_user_id
    )
    returning id into v_po_id;

    insert into public.approval_requests (
      organization_id, requested_by, action_type, status, title, explanation, payload
    ) values (
      p_organization_id,
      v_user_id,
      'send_purchase_order',
      'pending',
      'Order ' || v_qty || ' ' || v_product.unit || ' of ' || v_product.name,
      'Stock is at or below the reorder level. XiAV drafted a supply order for ' ||
        v_supplier.name || '. Nothing is sent until you tap OK.',
      jsonb_build_object('purchaseOrderId', v_po_id)
    );

    insert into public.shop_activity (
      organization_id, kind, title, detail, href, resource_type, resource_id
    ) values (
      p_organization_id, 'needs_you',
      'Supply order waiting for your OK',
      v_product.name || ' is running low. Review the draft for ' || v_supplier.name || '.',
      '/dashboard/approvals', 'purchase_order', v_po_id
    );

    v_drafted := v_drafted + 1;
  end loop;

  return jsonb_build_object('drafted', v_drafted);
end;
$function$;

create or replace function public.send_approved_purchase_order(p_purchase_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_po public.purchase_orders%rowtype;
  v_role text;
  v_token text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select * into v_po from public.purchase_orders where id = p_purchase_order_id for update;
  if not found then
    raise exception 'That supply order could not be found.' using errcode = '22023';
  end if;

  select om.role into v_role
  from public.organization_members as om
  where om.organization_id = v_po.organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager') then
    raise exception 'Only an owner, admin or manager can send a supply order.' using errcode = '42501';
  end if;

  if v_po.status in ('sent', 'accepted', 'received') then
    return jsonb_build_object(
      'purchase_order_id', v_po.id,
      'public_token', v_po.public_token,
      'status', v_po.status,
      'already_sent', true
    );
  end if;

  if v_po.status not in ('drafted', 'waiting_ok', 'approved') then
    raise exception 'That supply order cannot be sent.' using errcode = '22023';
  end if;

  v_token := coalesce(
    v_po.public_token,
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  );

  update public.purchase_orders
    set status = 'sent',
        public_token = v_token,
        sent_at = now(),
        updated_at = now()
  where id = v_po.id;

  insert into public.shop_activity (
    organization_id, kind, title, detail, href, resource_type, resource_id
  ) values (
    v_po.organization_id, 'xiav_did',
    'Supply order sent',
    v_po.po_number || ' is ready for the supplier to accept or decline.',
    '/dashboard/supplies', 'purchase_order', v_po.id
  );

  return jsonb_build_object(
    'purchase_order_id', v_po.id,
    'public_token', v_token,
    'po_number', v_po.po_number,
    'status', 'sent',
    'already_sent', false
  );
end;
$function$;

create or replace function public.receive_purchase_order(p_purchase_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_po public.purchase_orders%rowtype;
  v_role text;
  v_amount numeric(14,2);
  v_supplier_name text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select * into v_po from public.purchase_orders where id = p_purchase_order_id for update;
  if not found then
    raise exception 'That supply order could not be found.' using errcode = '22023';
  end if;

  select om.role into v_role
  from public.organization_members as om
  where om.organization_id = v_po.organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You cannot mark this supply as received.' using errcode = '42501';
  end if;

  if v_po.status = 'received' then
    return jsonb_build_object('purchase_order_id', v_po.id, 'status', 'received', 'already_received', true);
  end if;

  if v_po.status not in ('accepted', 'sent') then
    raise exception 'Wait until the supplier has the order before marking it received.' using errcode = '22023';
  end if;

  if v_po.product_id is not null then
    insert into public.stock_movements (
      organization_id, product_id, movement_type, quantity_delta, note, recorded_by
    ) values (
      v_po.organization_id,
      v_po.product_id,
      'purchase',
      v_po.quantity,
      'Goods received for ' || v_po.po_number || '.',
      v_user_id
    );
  end if;

  v_amount := round(coalesce(v_po.unit_price, 0) * v_po.quantity, 2);
  select name into v_supplier_name from public.shop_suppliers where id = v_po.supplier_id;

  if v_amount > 0 then
    insert into public.cash_book_entries (
      organization_id, kind, amount, currency, description, category, recorded_by
    ) values (
      v_po.organization_id,
      'expense',
      v_amount,
      v_po.currency,
      left('Supplier payment: ' || coalesce(v_supplier_name, 'supplier') || ' · ' || v_po.product_name_snapshot, 180),
      'Stock to sell',
      v_user_id
    );
  end if;

  update public.purchase_orders
    set status = 'received',
        received_at = now(),
        updated_at = now()
  where id = v_po.id;

  insert into public.shop_activity (
    organization_id, kind, title, detail, href, resource_type, resource_id
  ) values (
    v_po.organization_id, 'xiav_did',
    'Stock received',
    v_po.product_name_snapshot || ' was added to My stock and money out was recorded.',
    '/dashboard/inventory', 'purchase_order', v_po.id
  );

  return jsonb_build_object(
    'purchase_order_id', v_po.id,
    'status', 'received',
    'stock_added', v_po.quantity,
    'money_out', v_amount,
    'already_received', false
  );
end;
$function$;

create or replace function public.draft_next_supplier_purchase_order(p_purchase_order_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_po public.purchase_orders%rowtype;
  v_next public.shop_suppliers%rowtype;
  v_new_id uuid;
  v_po_number text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select * into v_po from public.purchase_orders where id = p_purchase_order_id for update;
  if not found then
    raise exception 'That supply order could not be found.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.organization_members
    where organization_id = v_po.organization_id
      and user_id = v_user_id
      and role in ('owner', 'admin', 'manager', 'staff')
  ) then
    raise exception 'You cannot draft the next supply order.' using errcode = '42501';
  end if;

  if v_po.status not in ('declined', 'no_reply') then
    raise exception 'The next supplier is only suggested after a decline or no reply.' using errcode = '22023';
  end if;

  select s.* into v_next
  from public.product_suppliers as ps
  join public.shop_suppliers as s on s.id = ps.supplier_id
  where ps.organization_id = v_po.organization_id
    and ps.product_id = v_po.product_id
    and s.is_active = true
    and s.id <> v_po.supplier_id
    and not exists (
      select 1 from public.purchase_orders as older
      where older.organization_id = v_po.organization_id
        and older.product_id = v_po.product_id
        and older.supplier_id = s.id
        and older.status in ('declined', 'no_reply', 'waiting_ok', 'sent', 'accepted')
        and older.created_at >= v_po.created_at - interval '30 days'
    )
  order by ps.rank asc, s.name asc
  limit 1;

  if not found then
    select s.* into v_next
    from public.shop_suppliers as s
    where s.organization_id = v_po.organization_id
      and s.is_active = true
      and s.id <> v_po.supplier_id
    order by s.name
    limit 1;
  end if;

  if v_next.id is null then
    return jsonb_build_object('drafted', false, 'reason', 'no_other_supplier');
  end if;

  v_po_number := 'PO-' || to_char(timezone('Africa/Kampala', now()), 'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.purchase_orders (
    organization_id, supplier_id, product_id, po_number, status, quantity,
    unit_price, currency, product_name_snapshot, unit_snapshot, lead_time_days, created_by
  ) values (
    v_po.organization_id, v_next.id, v_po.product_id, v_po_number, 'waiting_ok', v_po.quantity,
    coalesce(v_next.usual_price, v_po.unit_price), v_po.currency, v_po.product_name_snapshot,
    v_po.unit_snapshot, v_next.lead_time_days, v_user_id
  )
  returning id into v_new_id;

  insert into public.approval_requests (
    organization_id, requested_by, action_type, status, title, explanation, payload
  ) values (
    v_po.organization_id, v_user_id, 'send_purchase_order', 'pending',
    'Try ' || v_next.name || ' for ' || v_po.product_name_snapshot,
    'The last supplier did not take this order. XiAV drafted the next supplier. Nothing is sent until you tap OK.',
    jsonb_build_object('purchaseOrderId', v_new_id)
  );

  return jsonb_build_object('drafted', true, 'purchase_order_id', v_new_id, 'supplier_name', v_next.name);
end;
$function$;

create or replace function public.mark_overdue_purchase_orders(p_organization_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_count integer := 0;
  v_po record;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.organization_members
    where organization_id = p_organization_id and user_id = v_user_id
  ) then
    raise exception 'You cannot update that business.' using errcode = '42501';
  end if;

  for v_po in
    select id
    from public.purchase_orders
    where organization_id = p_organization_id
      and status = 'sent'
      and sent_at is not null
      and sent_at <= now() - make_interval(days => greatest(lead_time_days, 1))
  loop
    update public.purchase_orders
      set status = 'no_reply', updated_at = now()
    where id = v_po.id;
    perform public.draft_next_supplier_purchase_order(v_po.id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.draft_low_stock_purchase_orders(uuid) from public, anon, authenticated;
revoke all on function public.send_approved_purchase_order(uuid) from public, anon, authenticated;
revoke all on function public.receive_purchase_order(uuid) from public, anon, authenticated;
revoke all on function public.draft_next_supplier_purchase_order(uuid) from public, anon, authenticated;
revoke all on function public.mark_overdue_purchase_orders(uuid) from public, anon, authenticated;

grant execute on function public.draft_low_stock_purchase_orders(uuid) to authenticated;
grant execute on function public.send_approved_purchase_order(uuid) to authenticated;
grant execute on function public.receive_purchase_order(uuid) to authenticated;
grant execute on function public.draft_next_supplier_purchase_order(uuid) to authenticated;
grant execute on function public.mark_overdue_purchase_orders(uuid) to authenticated;
