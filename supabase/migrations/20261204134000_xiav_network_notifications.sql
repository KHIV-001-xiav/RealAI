-- In-app notifications make matched demand and supplier quotations visible
-- to the relevant business members and buyer without exposing contact details.

create table public.network_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null
    check (event_type in ('demand_matched', 'supplier_quotation_received')),
  title text not null check (char_length(title) between 2 and 140),
  message text not null default '' check (char_length(message) <= 500),
  demand_id uuid not null references public.demand_requests(id) on delete cascade,
  match_id uuid references public.demand_matches(id) on delete cascade,
  offer_id uuid references public.supplier_offers(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index network_notifications_recipient_created
  on public.network_notifications (recipient_user_id, created_at desc);

create index network_notifications_recipient_unread
  on public.network_notifications (recipient_user_id, created_at desc)
  where read_at is null;

alter table public.network_notifications enable row level security;

revoke all on table public.network_notifications from public, anon, authenticated;
grant select (
  id, event_type, title, message, demand_id, match_id, offer_id, read_at, created_at
) on public.network_notifications to authenticated;
grant update (read_at) on public.network_notifications to authenticated;

create policy network_notifications_recipient_read
on public.network_notifications
for select to authenticated
using (recipient_user_id = (select auth.uid()));

create policy network_notifications_recipient_mark_read
on public.network_notifications
for update to authenticated
using (recipient_user_id = (select auth.uid()))
with check (recipient_user_id = (select auth.uid()));

create or replace function private.notify_supplier_of_new_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_quantity numeric(14,3);
  v_unit text;
  v_city text;
  v_district text;
begin
  select dr.title, dr.quantity, dr.unit, dr.city, dr.district
    into v_title, v_quantity, v_unit, v_city, v_district
  from public.demand_requests dr
  where dr.id = new.demand_id;

  if not found then
    return new;
  end if;

  insert into public.network_notifications (
    recipient_user_id,
    event_type,
    title,
    message,
    demand_id,
    match_id
  )
  select
    om.user_id,
    'demand_matched',
    'A customer need matches your supply',
    left(
      'A customer needs ' || v_quantity::text || ' ' || v_unit ||
      ' of ' || v_title || ' near ' || v_city || ', ' || v_district || '.',
      500
    ),
    new.demand_id,
    new.id
  from public.organization_members om
  where om.organization_id = new.organization_id
    and om.role in ('owner', 'admin', 'manager', 'staff');

  return new;
end;
$function$;

revoke all on function private.notify_supplier_of_new_match()
  from public, anon, authenticated;

create trigger demand_matches_notify_supplier
after insert on public.demand_matches
for each row execute function private.notify_supplier_of_new_match();

create or replace function private.notify_buyer_of_supplier_offer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_buyer_id uuid;
  v_business_name text;
  v_product_name text;
  v_quantity numeric(14,3);
  v_unit text;
begin
  select dr.user_id, bp.public_name, l.product_name, dr.unit
    into v_buyer_id, v_business_name, v_product_name, v_unit
  from public.demand_requests dr
  join public.business_network_profiles bp
    on bp.organization_id = new.organization_id
  join public.business_supply_listings l
    on l.id = new.listing_id
   and l.organization_id = new.organization_id
  where dr.id = new.demand_id;

  if not found or v_buyer_id is null then
    return new;
  end if;

  v_quantity := new.offered_quantity;

  insert into public.network_notifications (
    recipient_user_id,
    event_type,
    title,
    message,
    demand_id,
    match_id,
    offer_id
  )
  values (
    v_buyer_id,
    'supplier_quotation_received',
    'A supplier sent you a quotation',
    left(
      v_business_name || ' quoted ' || v_quantity::text || ' ' || v_unit ||
      ' of ' || v_product_name || ' at ' || new.unit_price::text || ' ' ||
      new.currency::text || ' per unit.',
      500
    ),
    new.demand_id,
    new.demand_match_id,
    new.id
  );

  return new;
end;
$function$;

revoke all on function private.notify_buyer_of_supplier_offer()
  from public, anon, authenticated;

create trigger supplier_offers_notify_buyer
after insert on public.supplier_offers
for each row execute function private.notify_buyer_of_supplier_offer();
