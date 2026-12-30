-- XiAV Marketplace foundation: verified seller discovery and private proof review.
-- Existing catalogue and supply listings remain the source of product and stock truth.

alter table public.business_network_profiles
  add column if not exists verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending_review', 'verified', 'rejected')),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users(id) on delete set null;

alter table public.business_supply_listings
  add column if not exists product_image_path text not null default '';

create table if not exists public.marketplace_seller_verifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  submitted_by uuid not null references auth.users(id) on delete restrict,
  legal_business_name text not null check (char_length(btrim(legal_business_name)) between 2 and 180),
  business_type text not null check (char_length(btrim(business_type)) between 2 and 80),
  verification_type text not null check (verification_type in (
    'business_registration', 'trading_license', 'local_business_letter'
  )),
  reference_number text not null default '' check (char_length(reference_number) <= 80),
  contact_phone text not null check (contact_phone ~ '^[0-9+() .-]{8,24}$'),
  document_path text not null check (char_length(document_path) between 8 and 500),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected')),
  review_note text not null default '' check (char_length(review_note) <= 500),
  reviewed_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists marketplace_seller_verifications_org_history
  on public.marketplace_seller_verifications (organization_id, submitted_at desc);
create index if not exists marketplace_seller_verifications_review_queue
  on public.marketplace_seller_verifications (status, submitted_at asc);

create unique index if not exists marketplace_seller_verifications_one_pending
  on public.marketplace_seller_verifications (organization_id)
  where status = 'pending_review';

alter table public.marketplace_seller_verifications enable row level security;
revoke all on table public.marketplace_seller_verifications from public, anon, authenticated;
grant select (
  id, organization_id, submitted_by, legal_business_name, business_type,
  verification_type, reference_number, contact_phone, status,
  review_note, submitted_at, reviewed_at
) on public.marketplace_seller_verifications to authenticated;
grant insert (
  organization_id, submitted_by, legal_business_name, business_type,
  verification_type, reference_number, contact_phone, document_path, status
) on public.marketplace_seller_verifications to authenticated;

create policy marketplace_verifications_workspace_read
on public.marketplace_seller_verifications
for select to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = marketplace_seller_verifications.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

create policy marketplace_verifications_manager_submit
on public.marketplace_seller_verifications
for insert to authenticated
with check (
  submitted_by = (select auth.uid())
  and status = 'pending_review'
  and exists (
    select 1
    from public.organization_members om
    where om.organization_id = marketplace_seller_verifications.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

-- A verification row must point to a real private object in that business/user folder.
create or replace function private.guard_marketplace_verification_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if split_part(new.document_path, '/', 1) <> new.organization_id::text
     or split_part(new.document_path, '/', 2) <> new.submitted_by::text
     or not exists (
       select 1
       from storage.objects so
       where so.bucket_id = 'marketplace-verification-documents'
         and so.name = new.document_path
     ) then
    raise exception 'marketplace-verification-document-missing'
      using errcode = '22023';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_marketplace_verification_document() from public, anon, authenticated;

create trigger marketplace_verification_document_guard
before insert on public.marketplace_seller_verifications
for each row execute function private.guard_marketplace_verification_document();

create or replace function private.mark_marketplace_seller_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.business_network_profiles
    set verification_status = 'pending_review',
        verified_at = null,
        verified_by = null,
        updated_at = now()
  where organization_id = new.organization_id;
  return new;
end;
$function$;

revoke all on function private.mark_marketplace_seller_pending() from public, anon, authenticated;

create trigger marketplace_verification_submission_updates_profile
after insert on public.marketplace_seller_verifications
for each row execute function private.mark_marketplace_seller_pending();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'marketplace-verification-documents',
  'marketplace-verification-documents',
  false,
  8388608,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy marketplace_verification_documents_manager_upload
on storage.objects for insert to authenticated
with check (
  bucket_id = 'marketplace-verification-documents'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1
    from public.organization_members om
    where om.organization_id::text = (storage.foldername(name))[1]
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

-- Keep real seller-uploaded product photos in sync with the catalogue snapshot.
create or replace function private.sync_network_listing_product_image()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  select coalesce(p.image_path, '')
    into new.product_image_path
  from public.products p
  where p.id = new.product_id
    and p.organization_id = new.organization_id
    and p.is_active is true;

  if not found then
    raise exception 'Choose an active product from this business.' using errcode = '22023';
  end if;

  return new;
end;
$function$;

revoke all on function private.sync_network_listing_product_image() from public, anon, authenticated;

drop trigger if exists business_supply_listing_sync_product_image
  on public.business_supply_listings;
create trigger business_supply_listing_sync_product_image
before insert or update of organization_id, product_id
on public.business_supply_listings
for each row execute function private.sync_network_listing_product_image();

create or replace function private.refresh_network_listing_product_image()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.business_supply_listings l
    set product_image_path = coalesce(new.image_path, ''),
        updated_at = now()
  where l.product_id = new.id
    and l.organization_id = new.organization_id;
  return new;
end;
$function$;

revoke all on function private.refresh_network_listing_product_image() from public, anon, authenticated;

update public.business_supply_listings l
  set product_image_path = coalesce(p.image_path, '')
from public.products p
where p.id = l.product_id
  and p.organization_id = l.organization_id;

drop trigger if exists products_refresh_network_listing_image on public.products;
create trigger products_refresh_network_listing_image
after update of image_path on public.products
for each row execute function private.refresh_network_listing_product_image();

-- Public marketplace discovery only sees explicitly published, approved supply.
drop policy if exists business_network_profiles_public_read
  on public.business_network_profiles;
drop policy if exists business_network_profiles_authenticated_read
  on public.business_network_profiles;
create policy business_network_profiles_public_read
on public.business_network_profiles
for select to anon
using (is_published is true and verification_status = 'verified');
create policy business_network_profiles_authenticated_read
on public.business_network_profiles
for select to authenticated
using (
  (is_published is true and verification_status = 'verified')
  or exists (
    select 1
    from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
  )
);

-- Remove the earlier broad anonymous profile grants and expose only the public
-- storefront fields plus the flags required by the marketplace RLS predicates.
revoke select on public.business_network_profiles from anon;
revoke select (
  organization_id, public_name, about, country_code, district, city,
  operating_areas, is_published, accepts_demand, created_at, updated_at,
  verification_status, verified_at, verified_by
) on public.business_network_profiles from anon;
grant select (
  organization_id, public_name, about, country_code, district, city,
  operating_areas, is_published, accepts_demand, verification_status
) on public.business_network_profiles to anon;

-- Anonymous storefront visitors need only fields rendered by the public store.
revoke select on public.storefront_settings from anon;
revoke select (
  organization_id, store_slug, store_name, description, whatsapp_phone,
  currency, is_published, created_at, updated_at
) on public.storefront_settings from anon;
grant select (
  organization_id, store_slug, store_name, description, whatsapp_phone,
  currency, is_published
) on public.storefront_settings to anon;

-- Authenticated members retain the existing full workspace access to profiles.

drop policy if exists business_supply_listings_authenticated_read
  on public.business_supply_listings;
drop policy if exists business_supply_listings_public_marketplace_read
  on public.business_supply_listings;

create policy business_supply_listings_authenticated_read
on public.business_supply_listings
for select to authenticated
using (
  (
    is_active is true
    and exists (
      select 1
      from public.business_network_profiles bp
      where bp.organization_id = business_supply_listings.organization_id
        and bp.is_published is true
        and bp.accepts_demand is true
        and bp.verification_status = 'verified'
    )
  )
  or exists (
    select 1
    from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy business_supply_listings_public_marketplace_read
on public.business_supply_listings
for select to anon
using (
  is_active is true
  and exists (
    select 1
    from public.business_network_profiles bp
    where bp.organization_id = business_supply_listings.organization_id
      and bp.is_published is true
      and bp.accepts_demand is true
      and bp.verification_status = 'verified'
  )
);

grant select (
  id, organization_id, product_name, product_category, product_unit,
  product_image_path, available_quantity, minimum_order_quantity,
  asking_price, currency, lead_time_days, updated_at, is_active
) on public.business_supply_listings to anon, authenticated;

-- Historical matches/offers must not expose an unverified supplier to buyers.
drop policy if exists demand_matches_buyer_or_supplier_read on public.demand_matches;
create policy demand_matches_buyer_or_supplier_read
on public.demand_matches
for select to authenticated
using (
  (
    private.is_demand_owner(demand_id)
    and exists (
      select 1
      from public.business_supply_listings l
      join public.business_network_profiles bp
        on bp.organization_id = l.organization_id
      where l.id = demand_matches.listing_id
        and l.organization_id = demand_matches.organization_id
        and l.is_active is true
        and bp.is_published is true
        and bp.accepts_demand is true
        and bp.verification_status = 'verified'
    )
  )
  or private.is_network_workspace_member(organization_id)
);

drop policy if exists supplier_offers_buyer_or_supplier_read on public.supplier_offers;
create policy supplier_offers_buyer_or_supplier_read
on public.supplier_offers
for select to authenticated
using (
  (
    private.is_demand_owner(demand_id)
    and exists (
      select 1
      from public.business_network_profiles bp
      where bp.organization_id = supplier_offers.organization_id
        and bp.is_published is true
        and bp.accepts_demand is true
        and bp.verification_status = 'verified'
    )
  )
  or private.is_network_workspace_member(organization_id)
);

-- Matching runs through privileged database functions, so also gate generated matches here.
create or replace function private.skip_unverified_marketplace_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (
    select 1
    from public.business_supply_listings l
    join public.business_network_profiles bp
      on bp.organization_id = l.organization_id
    where l.id = new.listing_id
      and l.organization_id = new.organization_id
      and l.is_active is true
      and bp.is_published is true
      and bp.accepts_demand is true
      and bp.verification_status = 'verified'
  ) then
    return null;
  end if;
  return new;
end;
$function$;

revoke all on function private.skip_unverified_marketplace_match() from public, anon, authenticated;

create trigger demand_matches_verified_supplier_only
before insert on public.demand_matches
for each row execute function private.skip_unverified_marketplace_match();

-- Prevent an unverified business from submitting supplier offers or starting a trade.
create or replace function private.require_verified_marketplace_supplier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
begin
  if tg_table_name = 'trade_agreements' then
    v_organization_id := new.supplier_organization_id;
  else
    v_organization_id := new.organization_id;
  end if;

  if not exists (
    select 1
    from public.business_network_profiles bp
    where bp.organization_id = v_organization_id
      and bp.verification_status = 'verified'
      and bp.is_published is true
      and bp.accepts_demand is true
  ) then
    raise exception 'marketplace-seller-verification-required'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

revoke all on function private.require_verified_marketplace_supplier() from public, anon, authenticated;

drop trigger if exists supplier_offers_require_verified_marketplace_seller
  on public.supplier_offers;
create trigger supplier_offers_require_verified_marketplace_seller
before insert on public.supplier_offers
for each row execute function private.require_verified_marketplace_supplier();

drop trigger if exists trade_agreements_require_verified_marketplace_seller
  on public.trade_agreements;
create trigger trade_agreements_require_verified_marketplace_seller
before insert on public.trade_agreements
for each row execute function private.require_verified_marketplace_supplier();

-- Retail storefronts and their order requests are also marketplace transactions.
drop policy if exists storefront_public_read_published on public.storefront_settings;
create policy storefront_public_read_published
on public.storefront_settings
for select to anon, authenticated
using (
  is_published is true
  and exists (
    select 1
    from public.business_network_profiles bp
    where bp.organization_id = storefront_settings.organization_id
      and bp.is_published is true
      and bp.verification_status = 'verified'
  )
);

drop policy if exists storefront_members_read on public.storefront_settings;
create policy storefront_members_read
on public.storefront_settings
for select to authenticated
using (
  (
    is_published is true
    and exists (
      select 1
      from public.business_network_profiles bp
      where bp.organization_id = storefront_settings.organization_id
        and bp.is_published is true
        and bp.verification_status = 'verified'
    )
  )
  or exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
  )
);

create or replace function private.require_verified_storefront_seller()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' and new.status <> 'converted' then
    return new;
  end if;

  if not exists (
    select 1
    from public.business_network_profiles bp
    join public.storefront_settings sf
      on sf.organization_id = bp.organization_id
    where bp.organization_id = new.organization_id
      and bp.is_published is true
      and bp.verification_status = 'verified'
      and sf.is_published is true
  ) then
    raise exception 'marketplace-seller-verification-required'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

revoke all on function private.require_verified_storefront_seller() from public, anon, authenticated;

create trigger storefront_order_requests_verified_seller_insert
before insert on public.storefront_order_requests
for each row execute function private.require_verified_storefront_seller();

create trigger storefront_order_requests_verified_seller_conversion
before update of status on public.storefront_order_requests
for each row execute function private.require_verified_storefront_seller();

-- Review is a privileged, atomic operation invoked only by the server using its secret key.
create or replace function public.review_marketplace_seller_verification(
  p_verification_id uuid,
  p_status text,
  p_review_note text,
  p_reviewer_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.marketplace_seller_verifications%rowtype;
begin
  if p_status not in ('approved', 'rejected') then
    raise exception 'marketplace-invalid-review-status';
  end if;
  if char_length(coalesce(p_review_note, '')) > 500 then
    raise exception 'marketplace-review-note-too-long';
  end if;
  if not exists (
    select 1
    from public.xiav_platform_admins pa
    where pa.user_id = p_reviewer_id
  ) then
    raise exception 'marketplace-reviewer-not-authorized'
      using errcode = '42501';
  end if;

  select *
    into v_request
  from public.marketplace_seller_verifications
  where id = p_verification_id
  for update;

  if not found or v_request.status <> 'pending_review' then
    raise exception 'marketplace-verification-not-pending';
  end if;

  update public.marketplace_seller_verifications
    set status = p_status,
        review_note = coalesce(p_review_note, ''),
        reviewed_by = p_reviewer_id,
        reviewed_at = now()
  where id = p_verification_id;

  update public.business_network_profiles
    set verification_status = case when p_status = 'approved' then 'verified' else 'rejected' end,
        is_published = case when p_status = 'approved' then true else is_published end,
        verified_at = case when p_status = 'approved' then now() else null end,
        verified_by = case when p_status = 'approved' then p_reviewer_id else null end,
        updated_at = now()
  where organization_id = v_request.organization_id;

  return p_verification_id;
end;
$function$;

revoke all on function public.review_marketplace_seller_verification(uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.review_marketplace_seller_verification(uuid, text, text, uuid)
  to service_role;
