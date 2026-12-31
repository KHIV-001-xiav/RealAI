-- XiAV schema-only baseline snapshot extracted from production metadata (2026-12-18).

-- This is a clean-development-project baseline, NOT a replacement for the historical production migration chain.

-- No organization, customer, product, order, auth-user, secret, or storage-object rows are copied.

create extension if not exists "pgcrypto";

create extension if not exists "uuid-ossp";

create schema if not exists private;

grant usage on schema public to anon, authenticated;

grant usage on schema private to authenticated;

create table public."audit_events" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "actor_id" uuid,
  "event_type" text not null,
  "resource_type" text not null,
  "resource_id" uuid,
  "details" jsonb default '{}'::jsonb not null,
  "created_at" timestamp with time zone default now() not null
);

create table public."business_network_profiles" (
  "organization_id" uuid not null,
  "public_name" text not null,
  "about" text default ''::text not null,
  "country_code" character(2) default 'UG'::bpchar not null,
  "district" text not null,
  "city" text not null,
  "operating_areas" text[] default '{}'::text[] not null,
  "is_published" boolean default false not null,
  "accepts_demand" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."business_supply_listings" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "product_id" uuid not null,
  "available_quantity" numeric(14,3) not null,
  "minimum_order_quantity" numeric(14,3) not null,
  "asking_price" numeric(14,2) not null,
  "currency" character(3) default 'UGX'::bpchar not null,
  "lead_time_days" integer default 0 not null,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "product_name" text default ''::text not null,
  "product_category" text default ''::text not null,
  "product_unit" text default 'unit'::text not null
);

create table public."customers" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "name" text not null,
  "business_name" text,
  "phone" text,
  "email" text,
  "notes" text,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."demand_matches" (
  "id" uuid default gen_random_uuid() not null,
  "demand_id" uuid not null,
  "listing_id" uuid not null,
  "organization_id" uuid not null,
  "match_score" integer not null,
  "match_reasons" text[] default '{}'::text[] not null,
  "created_at" timestamp with time zone default now() not null
);

create table public."demand_requests" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid default auth.uid() not null,
  "title" text not null,
  "description" text default ''::text not null,
  "category" text default ''::text not null,
  "quantity" numeric(14,3) not null,
  "unit" text not null,
  "max_unit_price" numeric(14,2),
  "currency" character(3) default 'UGX'::bpchar not null,
  "country_code" character(2) default 'UG'::bpchar not null,
  "district" text not null,
  "city" text not null,
  "needed_by" date,
  "status" text default 'open'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."network_notifications" (
  "id" uuid default gen_random_uuid() not null,
  "recipient_user_id" uuid not null,
  "event_type" text not null,
  "title" text not null,
  "message" text default ''::text not null,
  "demand_id" uuid not null,
  "match_id" uuid,
  "offer_id" uuid,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "trade_agreement_id" uuid
);

create table public."order_items" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "order_id" uuid not null,
  "product_id" uuid,
  "product_name_snapshot" text not null,
  "quantity" numeric(14,3) not null,
  "unit_price" numeric(14,2) not null,
  "line_total" numeric(14,2) generated always as (round((quantity * unit_price), 2)) stored,
  "created_at" timestamp with time zone default now() not null
);

create table public."orders" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "order_number" text not null,
  "customer_id" uuid,
  "status" text default 'draft'::text not null,
  "payment_status" text default 'unpaid'::text not null,
  "currency" character(3) default 'UGX'::bpchar not null,
  "total_amount" numeric(14,2) default 0 not null,
  "notes" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "request_key" uuid,
  "trade_agreement_id" uuid
);

create table public."organization_members" (
  "organization_id" uuid not null,
  "user_id" uuid not null,
  "role" text default 'owner'::text not null,
  "created_at" timestamp with time zone default now() not null
);

create table public."organizations" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "slug" text not null,
  "country_code" character(2) default 'UG'::bpchar not null,
  "default_currency" character(3) default 'UGX'::bpchar not null,
  "created_by" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "is_archived" boolean default false not null
);

create table public."products" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "sku" text not null,
  "name" text not null,
  "category" text,
  "unit" text default 'unit'::text not null,
  "cost_price" numeric(14,2),
  "selling_price" numeric(14,2) default 0 not null,
  "reorder_level" numeric(14,3) default 0 not null,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "image_path" text,
  "image_hash" text
);

create table public."profiles" (
  "id" uuid not null,
  "display_name" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."stock_movements" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "product_id" uuid not null,
  "order_id" uuid,
  "movement_type" text not null,
  "quantity_delta" numeric(14,3) not null,
  "note" text,
  "recorded_by" uuid not null,
  "created_at" timestamp with time zone default now() not null
);

create table public."storefront_order_requests" (
  "id" uuid default gen_random_uuid() not null,
  "organization_id" uuid not null,
  "request_key" uuid not null,
  "request_number" text not null,
  "customer_name" text not null,
  "customer_phone" text not null,
  "customer_note" text default ''::text not null,
  "items" jsonb not null,
  "estimated_total" numeric(14,2) not null,
  "currency" character(3) not null,
  "status" text default 'new'::text not null,
  "order_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."storefront_settings" (
  "organization_id" uuid not null,
  "store_slug" text not null,
  "store_name" text not null,
  "description" text default ''::text not null,
  "whatsapp_phone" text,
  "currency" character(3) default 'UGX'::bpchar not null,
  "is_published" boolean default false not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."supplier_offers" (
  "id" uuid default gen_random_uuid() not null,
  "demand_match_id" uuid not null,
  "demand_id" uuid not null,
  "listing_id" uuid not null,
  "organization_id" uuid not null,
  "offered_quantity" numeric(14,3) not null,
  "unit_price" numeric(14,2) not null,
  "currency" character(3) not null,
  "lead_time_days" integer not null,
  "notes" text default ''::text not null,
  "status" text default 'sent'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table public."trade_agreements" (
  "id" uuid default gen_random_uuid() not null,
  "agreement_number" text default ((('XTA-'::text || to_char(timezone('utc'::text, now()), 'YYMMDD'::text)) || '-'::text) || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 8))) not null,
  "demand_id" uuid not null,
  "demand_match_id" uuid not null,
  "offer_id" uuid not null,
  "listing_id" uuid not null,
  "buyer_user_id" uuid not null,
  "supplier_organization_id" uuid not null,
  "product_name_snapshot" text not null,
  "quantity" numeric(14,3) not null,
  "unit" text not null,
  "unit_price" numeric(14,2) not null,
  "currency" character(3) not null,
  "lead_time_days" integer not null,
  "status" text default 'awaiting_supplier'::text not null,
  "buyer_note" text default ''::text not null,
  "supplier_note" text default ''::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "supplier_responded_at" timestamp with time zone,
  "buyer_confirmed_at" timestamp with time zone,
  "dispatched_at" timestamp with time zone,
  "received_at" timestamp with time zone,
  "order_number" text
);

alter table public."audit_events" add constraint "audit_events_details_check" CHECK (jsonb_typeof(details) = 'object'::text);

alter table public."audit_events" add constraint "audit_events_event_type_check" CHECK (char_length(event_type) >= 1 AND char_length(event_type) <= 100);

alter table public."audit_events" add constraint "audit_events_pkey" PRIMARY KEY (id);

alter table public."audit_events" add constraint "audit_events_resource_type_check" CHECK (char_length(resource_type) >= 1 AND char_length(resource_type) <= 80);

alter table public."business_network_profiles" add constraint "business_network_profiles_about_check" CHECK (char_length(about) <= 700);

alter table public."business_network_profiles" add constraint "business_network_profiles_city_check" CHECK (char_length(city) >= 2 AND char_length(city) <= 100);

alter table public."business_network_profiles" add constraint "business_network_profiles_country_code_check" CHECK (country_code ~ '^[A-Z]{2}$'::text);

alter table public."business_network_profiles" add constraint "business_network_profiles_district_check" CHECK (char_length(district) >= 2 AND char_length(district) <= 100);

alter table public."business_network_profiles" add constraint "business_network_profiles_pkey" PRIMARY KEY (organization_id);

alter table public."business_network_profiles" add constraint "business_network_profiles_public_name_check" CHECK (char_length(public_name) >= 2 AND char_length(public_name) <= 120);

alter table public."business_supply_listings" add constraint "business_supply_listings_asking_price_check" CHECK (asking_price >= 0::numeric);

alter table public."business_supply_listings" add constraint "business_supply_listings_available_nonnegative" CHECK (available_quantity >= 0::numeric);

alter table public."business_supply_listings" add constraint "business_supply_listings_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."business_supply_listings" add constraint "business_supply_listings_lead_time_days_check" CHECK (lead_time_days >= 0 AND lead_time_days <= 365);

alter table public."business_supply_listings" add constraint "business_supply_listings_minimum_order_quantity_check" CHECK (minimum_order_quantity > 0::numeric);

alter table public."business_supply_listings" add constraint "business_supply_listings_minimum_when_active" CHECK (is_active IS FALSE OR available_quantity > 0::numeric AND minimum_order_quantity <= available_quantity);

alter table public."business_supply_listings" add constraint "business_supply_listings_one_product_per_business" UNIQUE (organization_id, product_id);

alter table public."business_supply_listings" add constraint "business_supply_listings_pkey" PRIMARY KEY (id);

alter table public."customers" add constraint "customers_business_name_check" CHECK (business_name IS NULL OR char_length(business_name) <= 160);

alter table public."customers" add constraint "customers_email_check" CHECK (email IS NULL OR char_length(email) <= 254);

alter table public."customers" add constraint "customers_name_check" CHECK (char_length(name) >= 1 AND char_length(name) <= 160);

alter table public."customers" add constraint "customers_notes_check" CHECK (notes IS NULL OR char_length(notes) <= 4000);

alter table public."customers" add constraint "customers_organization_id_id_key" UNIQUE (organization_id, id);

alter table public."customers" add constraint "customers_phone_check" CHECK (phone IS NULL OR char_length(phone) <= 40);

alter table public."customers" add constraint "customers_pkey" PRIMARY KEY (id);

alter table public."demand_matches" add constraint "demand_matches_match_score_check" CHECK (match_score >= 0 AND match_score <= 100);

alter table public."demand_matches" add constraint "demand_matches_pkey" PRIMARY KEY (id);

alter table public."demand_matches" add constraint "demand_matches_unique_listing" UNIQUE (demand_id, listing_id);

alter table public."demand_requests" add constraint "demand_requests_category_check" CHECK (char_length(category) <= 100);

alter table public."demand_requests" add constraint "demand_requests_city_check" CHECK (char_length(city) >= 2 AND char_length(city) <= 100);

alter table public."demand_requests" add constraint "demand_requests_country_code_check" CHECK (country_code ~ '^[A-Z]{2}$'::text);

alter table public."demand_requests" add constraint "demand_requests_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."demand_requests" add constraint "demand_requests_description_check" CHECK (char_length(description) <= 1200);

alter table public."demand_requests" add constraint "demand_requests_district_check" CHECK (char_length(district) >= 2 AND char_length(district) <= 100);

alter table public."demand_requests" add constraint "demand_requests_max_unit_price_check" CHECK (max_unit_price IS NULL OR max_unit_price >= 0::numeric);

alter table public."demand_requests" add constraint "demand_requests_pkey" PRIMARY KEY (id);

alter table public."demand_requests" add constraint "demand_requests_quantity_check" CHECK (quantity > 0::numeric);

alter table public."demand_requests" add constraint "demand_requests_status_check" CHECK (status = ANY (ARRAY['open'::text, 'closed'::text]));

alter table public."demand_requests" add constraint "demand_requests_title_check" CHECK (char_length(title) >= 3 AND char_length(title) <= 160);

alter table public."demand_requests" add constraint "demand_requests_unit_check" CHECK (char_length(unit) >= 1 AND char_length(unit) <= 24);

alter table public."network_notifications" add constraint "network_notifications_event_type_check" CHECK (event_type = ANY (ARRAY['demand_matched'::text, 'supplier_quotation_received'::text, 'trade_agreement_update'::text]));

alter table public."network_notifications" add constraint "network_notifications_message_check" CHECK (char_length(message) <= 500);

alter table public."network_notifications" add constraint "network_notifications_pkey" PRIMARY KEY (id);

alter table public."network_notifications" add constraint "network_notifications_title_check" CHECK (char_length(title) >= 2 AND char_length(title) <= 140);

alter table public."order_items" add constraint "order_items_pkey" PRIMARY KEY (id);

alter table public."order_items" add constraint "order_items_product_name_snapshot_check" CHECK (char_length(product_name_snapshot) >= 1 AND char_length(product_name_snapshot) <= 180);

alter table public."order_items" add constraint "order_items_quantity_check" CHECK (quantity > 0::numeric);

alter table public."order_items" add constraint "order_items_unit_price_check" CHECK (unit_price >= 0::numeric);

alter table public."orders" add constraint "orders_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."orders" add constraint "orders_notes_check" CHECK (notes IS NULL OR char_length(notes) <= 4000);

alter table public."orders" add constraint "orders_order_number_check" CHECK (char_length(order_number) >= 1 AND char_length(order_number) <= 80);

alter table public."orders" add constraint "orders_organization_id_id_key" UNIQUE (organization_id, id);

alter table public."orders" add constraint "orders_organization_id_order_number_key" UNIQUE (organization_id, order_number);

alter table public."orders" add constraint "orders_payment_status_check" CHECK (payment_status = ANY (ARRAY['unpaid'::text, 'partially_paid'::text, 'paid'::text, 'refunded'::text, 'under_review'::text]));

alter table public."orders" add constraint "orders_pkey" PRIMARY KEY (id);

alter table public."orders" add constraint "orders_status_check" CHECK (status = ANY (ARRAY['draft'::text, 'confirmed'::text, 'processing'::text, 'fulfilled'::text, 'cancelled'::text]));

alter table public."orders" add constraint "orders_total_amount_check" CHECK (total_amount >= 0::numeric);

alter table public."organization_members" add constraint "organization_members_pkey" PRIMARY KEY (organization_id, user_id);

alter table public."organization_members" add constraint "organization_members_role_check" CHECK (role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text, 'viewer'::text]));

alter table public."organizations" add constraint "organizations_country_code_check" CHECK (country_code ~ '^[A-Z]{2}$'::text);

alter table public."organizations" add constraint "organizations_default_currency_check" CHECK (default_currency ~ '^[A-Z]{3}$'::text);

alter table public."organizations" add constraint "organizations_id_created_by_key" UNIQUE (id, created_by);

alter table public."organizations" add constraint "organizations_name_check" CHECK (char_length(name) >= 2 AND char_length(name) <= 120);

alter table public."organizations" add constraint "organizations_pkey" PRIMARY KEY (id);

alter table public."organizations" add constraint "organizations_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text AND char_length(slug) <= 80);

alter table public."organizations" add constraint "organizations_slug_key" UNIQUE (slug);

alter table public."products" add constraint "products_category_check" CHECK (category IS NULL OR char_length(category) <= 100);

alter table public."products" add constraint "products_cost_price_check" CHECK (cost_price IS NULL OR cost_price >= 0::numeric);

alter table public."products" add constraint "products_name_check" CHECK (char_length(name) >= 1 AND char_length(name) <= 180);

alter table public."products" add constraint "products_organization_id_id_key" UNIQUE (organization_id, id);

alter table public."products" add constraint "products_organization_id_sku_key" UNIQUE (organization_id, sku);

alter table public."products" add constraint "products_pkey" PRIMARY KEY (id);

alter table public."products" add constraint "products_reorder_level_check" CHECK (reorder_level >= 0::numeric);

alter table public."products" add constraint "products_selling_price_check" CHECK (selling_price >= 0::numeric);

alter table public."products" add constraint "products_sku_check" CHECK (char_length(sku) >= 1 AND char_length(sku) <= 80);

alter table public."products" add constraint "products_unit_check" CHECK (char_length(unit) >= 1 AND char_length(unit) <= 24);

alter table public."profiles" add constraint "profiles_display_name_check" CHECK (display_name IS NULL OR char_length(display_name) <= 120);

alter table public."profiles" add constraint "profiles_pkey" PRIMARY KEY (id);

alter table public."stock_movements" add constraint "stock_movements_movement_type_check" CHECK (movement_type = ANY (ARRAY['opening_balance'::text, 'purchase'::text, 'sale'::text, 'return'::text, 'adjustment'::text, 'transfer_in'::text, 'transfer_out'::text]));

alter table public."stock_movements" add constraint "stock_movements_note_check" CHECK (note IS NULL OR char_length(note) <= 1000);

alter table public."stock_movements" add constraint "stock_movements_pkey" PRIMARY KEY (id);

alter table public."stock_movements" add constraint "stock_movements_quantity_delta_check" CHECK (quantity_delta <> 0::numeric);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_customer_name_check" CHECK (char_length(customer_name) >= 2 AND char_length(customer_name) <= 120);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_customer_note_check" CHECK (char_length(customer_note) <= 1000);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_customer_phone_check" CHECK (customer_phone ~ '^[0-9]{8,15}$'::text);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_estimated_total_check" CHECK (estimated_total >= 0::numeric);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_idempotency" UNIQUE (organization_id, request_key);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_items_check" CHECK (jsonb_typeof(items) = 'array'::text AND jsonb_array_length(items) >= 1 AND jsonb_array_length(items) <= 50);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_pkey" PRIMARY KEY (id);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_request_number_key" UNIQUE (request_number);

alter table public."storefront_order_requests" add constraint "storefront_order_requests_status_check" CHECK (status = ANY (ARRAY['new'::text, 'converted'::text, 'declined'::text]));

alter table public."storefront_settings" add constraint "storefront_settings_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."storefront_settings" add constraint "storefront_settings_description_check" CHECK (char_length(description) <= 500);

alter table public."storefront_settings" add constraint "storefront_settings_pkey" PRIMARY KEY (organization_id);

alter table public."storefront_settings" add constraint "storefront_settings_slug_format" CHECK (store_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text AND char_length(store_slug) >= 2 AND char_length(store_slug) <= 80);

alter table public."storefront_settings" add constraint "storefront_settings_store_name_check" CHECK (char_length(store_name) >= 2 AND char_length(store_name) <= 120);

alter table public."storefront_settings" add constraint "storefront_settings_store_slug_key" UNIQUE (store_slug);

alter table public."storefront_settings" add constraint "storefront_settings_whatsapp_phone_check" CHECK (whatsapp_phone IS NULL OR whatsapp_phone ~ '^[0-9]{8,15}$'::text);

alter table public."supplier_offers" add constraint "supplier_offers_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."supplier_offers" add constraint "supplier_offers_lead_time_days_check" CHECK (lead_time_days >= 0 AND lead_time_days <= 365);

alter table public."supplier_offers" add constraint "supplier_offers_notes_check" CHECK (char_length(notes) <= 1000);

alter table public."supplier_offers" add constraint "supplier_offers_offered_quantity_check" CHECK (offered_quantity > 0::numeric);

alter table public."supplier_offers" add constraint "supplier_offers_one_per_match" UNIQUE (demand_match_id);

alter table public."supplier_offers" add constraint "supplier_offers_pkey" PRIMARY KEY (id);

alter table public."supplier_offers" add constraint "supplier_offers_status_check" CHECK (status = ANY (ARRAY['sent'::text, 'withdrawn'::text]));

alter table public."supplier_offers" add constraint "supplier_offers_unit_price_check" CHECK (unit_price >= 0::numeric);

alter table public."trade_agreements" add constraint "trade_agreements_agreement_number_key" UNIQUE (agreement_number);

alter table public."trade_agreements" add constraint "trade_agreements_buyer_note_check" CHECK (char_length(buyer_note) <= 500);

alter table public."trade_agreements" add constraint "trade_agreements_currency_check" CHECK (currency ~ '^[A-Z]{3}$'::text);

alter table public."trade_agreements" add constraint "trade_agreements_id_supplier_unique" UNIQUE (id, supplier_organization_id);

alter table public."trade_agreements" add constraint "trade_agreements_lead_time_days_check" CHECK (lead_time_days >= 0 AND lead_time_days <= 365);

alter table public."trade_agreements" add constraint "trade_agreements_offer_id_key" UNIQUE (offer_id);

alter table public."trade_agreements" add constraint "trade_agreements_order_number_check" CHECK (order_number IS NULL OR char_length(order_number) >= 1 AND char_length(order_number) <= 80);

alter table public."trade_agreements" add constraint "trade_agreements_pkey" PRIMARY KEY (id);

alter table public."trade_agreements" add constraint "trade_agreements_product_name_snapshot_check" CHECK (char_length(product_name_snapshot) >= 1 AND char_length(product_name_snapshot) <= 180);

alter table public."trade_agreements" add constraint "trade_agreements_quantity_check" CHECK (quantity > 0::numeric);

alter table public."trade_agreements" add constraint "trade_agreements_status_check" CHECK (status = ANY (ARRAY['awaiting_supplier'::text, 'awaiting_buyer'::text, 'confirmed'::text, 'dispatched'::text, 'completed'::text, 'supplier_declined'::text, 'buyer_cancelled'::text, 'supplier_cancelled'::text]));

alter table public."trade_agreements" add constraint "trade_agreements_supplier_note_check" CHECK (char_length(supplier_note) <= 500);

alter table public."trade_agreements" add constraint "trade_agreements_unit_check" CHECK (char_length(unit) >= 1 AND char_length(unit) <= 24);

alter table public."trade_agreements" add constraint "trade_agreements_unit_price_check" CHECK (unit_price >= 0::numeric);

alter table public."audit_events" add constraint "audit_events_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

alter table public."audit_events" add constraint "audit_events_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."business_network_profiles" add constraint "business_network_profiles_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."business_supply_listings" add constraint "business_supply_listings_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."business_supply_listings" add constraint "business_supply_listings_product_id_fkey" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;

alter table public."customers" add constraint "customers_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."demand_matches" add constraint "demand_matches_demand_id_fkey" FOREIGN KEY (demand_id) REFERENCES demand_requests(id) ON DELETE CASCADE;

alter table public."demand_matches" add constraint "demand_matches_listing_id_fkey" FOREIGN KEY (listing_id) REFERENCES business_supply_listings(id) ON DELETE CASCADE;

alter table public."demand_matches" add constraint "demand_matches_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."demand_requests" add constraint "demand_requests_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public."network_notifications" add constraint "network_notifications_demand_id_fkey" FOREIGN KEY (demand_id) REFERENCES demand_requests(id) ON DELETE CASCADE;

alter table public."network_notifications" add constraint "network_notifications_match_id_fkey" FOREIGN KEY (match_id) REFERENCES demand_matches(id) ON DELETE CASCADE;

alter table public."network_notifications" add constraint "network_notifications_offer_id_fkey" FOREIGN KEY (offer_id) REFERENCES supplier_offers(id) ON DELETE CASCADE;

alter table public."network_notifications" add constraint "network_notifications_recipient_user_id_fkey" FOREIGN KEY (recipient_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public."network_notifications" add constraint "network_notifications_trade_agreement_id_fkey" FOREIGN KEY (trade_agreement_id) REFERENCES trade_agreements(id) ON DELETE SET NULL;

alter table public."order_items" add constraint "order_items_order_same_organization" FOREIGN KEY (organization_id, order_id) REFERENCES orders(organization_id, id) ON DELETE CASCADE;

alter table public."order_items" add constraint "order_items_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."order_items" add constraint "order_items_product_same_organization" FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id) ON DELETE RESTRICT;

alter table public."orders" add constraint "orders_customer_same_organization" FOREIGN KEY (organization_id, customer_id) REFERENCES customers(organization_id, id) ON DELETE RESTRICT;

alter table public."orders" add constraint "orders_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."orders" add constraint "orders_trade_agreement_same_workspace" FOREIGN KEY (trade_agreement_id, organization_id) REFERENCES trade_agreements(id, supplier_organization_id) ON DELETE RESTRICT;

alter table public."organization_members" add constraint "organization_members_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."organization_members" add constraint "organization_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public."organizations" add constraint "organizations_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public."products" add constraint "products_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."profiles" add constraint "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public."stock_movements" add constraint "stock_movements_order_same_organization" FOREIGN KEY (organization_id, order_id) REFERENCES orders(organization_id, id) ON DELETE RESTRICT;

alter table public."stock_movements" add constraint "stock_movements_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."stock_movements" add constraint "stock_movements_product_same_organization" FOREIGN KEY (organization_id, product_id) REFERENCES products(organization_id, id) ON DELETE RESTRICT;

alter table public."stock_movements" add constraint "stock_movements_recorded_by_fkey" FOREIGN KEY (recorded_by) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public."storefront_order_requests" add constraint "storefront_order_requests_order_id_fkey" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL;

alter table public."storefront_order_requests" add constraint "storefront_order_requests_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."storefront_settings" add constraint "storefront_settings_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."supplier_offers" add constraint "supplier_offers_demand_id_fkey" FOREIGN KEY (demand_id) REFERENCES demand_requests(id) ON DELETE CASCADE;

alter table public."supplier_offers" add constraint "supplier_offers_demand_match_id_fkey" FOREIGN KEY (demand_match_id) REFERENCES demand_matches(id) ON DELETE CASCADE;

alter table public."supplier_offers" add constraint "supplier_offers_listing_id_fkey" FOREIGN KEY (listing_id) REFERENCES business_supply_listings(id) ON DELETE CASCADE;

alter table public."supplier_offers" add constraint "supplier_offers_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;

alter table public."trade_agreements" add constraint "trade_agreements_buyer_user_id_fkey" FOREIGN KEY (buyer_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public."trade_agreements" add constraint "trade_agreements_demand_id_fkey" FOREIGN KEY (demand_id) REFERENCES demand_requests(id) ON DELETE RESTRICT;

alter table public."trade_agreements" add constraint "trade_agreements_demand_match_id_fkey" FOREIGN KEY (demand_match_id) REFERENCES demand_matches(id) ON DELETE RESTRICT;

alter table public."trade_agreements" add constraint "trade_agreements_listing_id_fkey" FOREIGN KEY (listing_id) REFERENCES business_supply_listings(id) ON DELETE RESTRICT;

alter table public."trade_agreements" add constraint "trade_agreements_offer_id_fkey" FOREIGN KEY (offer_id) REFERENCES supplier_offers(id) ON DELETE RESTRICT;

alter table public."trade_agreements" add constraint "trade_agreements_supplier_organization_id_fkey" FOREIGN KEY (supplier_organization_id) REFERENCES organizations(id) ON DELETE RESTRICT;

CREATE INDEX audit_events_actor_id_idx ON public.audit_events USING btree (actor_id);

CREATE INDEX audit_events_org_created_idx ON public.audit_events USING btree (organization_id, created_at DESC);

CREATE INDEX business_supply_listings_active_currency ON public.business_supply_listings USING btree (currency, is_active, organization_id);

CREATE INDEX business_supply_listings_product ON public.business_supply_listings USING btree (product_id, organization_id);

CREATE INDEX customers_org_name_idx ON public.customers USING btree (organization_id, name);

CREATE INDEX demand_matches_demand_score ON public.demand_matches USING btree (demand_id, match_score DESC);

CREATE INDEX demand_matches_supplier_created ON public.demand_matches USING btree (organization_id, created_at DESC);

CREATE INDEX demand_requests_open_location ON public.demand_requests USING btree (status, country_code, district, city);

CREATE INDEX demand_requests_owner_created ON public.demand_requests USING btree (user_id, created_at DESC);

CREATE INDEX network_notifications_recipient_created ON public.network_notifications USING btree (recipient_user_id, created_at DESC);

CREATE INDEX network_notifications_recipient_unread ON public.network_notifications USING btree (recipient_user_id, created_at DESC) WHERE (read_at IS NULL);

CREATE INDEX network_notifications_trade_agreement ON public.network_notifications USING btree (trade_agreement_id) WHERE (trade_agreement_id IS NOT NULL);

CREATE INDEX order_items_org_order_idx ON public.order_items USING btree (organization_id, order_id);

CREATE INDEX order_items_org_product_idx ON public.order_items USING btree (organization_id, product_id);

CREATE INDEX orders_org_created_idx ON public.orders USING btree (organization_id, created_at DESC);

CREATE INDEX orders_org_customer_idx ON public.orders USING btree (organization_id, customer_id);

CREATE UNIQUE INDEX orders_org_request_key_uidx ON public.orders USING btree (organization_id, request_key) WHERE (request_key IS NOT NULL);

CREATE UNIQUE INDEX orders_trade_agreement_uidx ON public.orders USING btree (trade_agreement_id) WHERE (trade_agreement_id IS NOT NULL);

CREATE INDEX orders_trade_agreement_workspace_idx ON public.orders USING btree (trade_agreement_id, organization_id) WHERE (trade_agreement_id IS NOT NULL);

CREATE INDEX organization_members_user_idx ON public.organization_members USING btree (user_id, organization_id);

CREATE INDEX organizations_active_created_idx ON public.organizations USING btree (created_at) WHERE (is_archived IS FALSE);

CREATE INDEX organizations_created_by_idx ON public.organizations USING btree (created_by);

CREATE UNIQUE INDEX products_org_image_hash_uidx ON public.products USING btree (organization_id, image_hash) WHERE (image_hash IS NOT NULL);

CREATE INDEX products_org_name_idx ON public.products USING btree (organization_id, name);

CREATE INDEX stock_movements_org_order_idx ON public.stock_movements USING btree (organization_id, order_id);

CREATE INDEX stock_movements_org_product_created_idx ON public.stock_movements USING btree (organization_id, product_id, created_at DESC);

CREATE INDEX stock_movements_recorded_by_idx ON public.stock_movements USING btree (recorded_by);

CREATE INDEX storefront_order_requests_workspace_phone_created ON public.storefront_order_requests USING btree (organization_id, customer_phone, created_at DESC);

CREATE INDEX storefront_order_requests_workspace_status_created ON public.storefront_order_requests USING btree (organization_id, status, created_at DESC);

CREATE INDEX supplier_offers_demand_created ON public.supplier_offers USING btree (demand_id, created_at DESC);

CREATE INDEX supplier_offers_supplier_created ON public.supplier_offers USING btree (organization_id, created_at DESC);

CREATE INDEX trade_agreements_buyer_status ON public.trade_agreements USING btree (buyer_user_id, status, created_at DESC);

CREATE INDEX trade_agreements_demand_match ON public.trade_agreements USING btree (demand_match_id);

CREATE INDEX trade_agreements_listing_reservations ON public.trade_agreements USING btree (listing_id, status) WHERE (status = ANY (ARRAY['awaiting_buyer'::text, 'confirmed'::text, 'dispatched'::text]));

CREATE UNIQUE INDEX trade_agreements_one_active_per_demand ON public.trade_agreements USING btree (demand_id) WHERE (status = ANY (ARRAY['awaiting_supplier'::text, 'awaiting_buyer'::text, 'confirmed'::text, 'dispatched'::text]));

CREATE INDEX trade_agreements_supplier_status ON public.trade_agreements USING btree (supplier_organization_id, status, created_at DESC);

alter table public."audit_events" enable row level security;

alter table public."business_network_profiles" enable row level security;

alter table public."business_supply_listings" enable row level security;

alter table public."customers" enable row level security;

alter table public."demand_matches" enable row level security;

alter table public."demand_requests" enable row level security;

alter table public."network_notifications" enable row level security;

alter table public."order_items" enable row level security;

alter table public."orders" enable row level security;

alter table public."organization_members" enable row level security;

alter table public."organizations" enable row level security;

alter table public."products" enable row level security;

alter table public."profiles" enable row level security;

alter table public."stock_movements" enable row level security;

alter table public."storefront_order_requests" enable row level security;

alter table public."storefront_settings" enable row level security;

alter table public."supplier_offers" enable row level security;

alter table public."trade_agreements" enable row level security;

CREATE OR REPLACE FUNCTION private.add_organization_creator_as_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or auth.uid() is distinct from new.created_by then
    raise exception 'Organization creator must match the authenticated user';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.created_by, 'owner');

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.can_manage_network_workspace(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
  );
$function$
;

CREATE OR REPLACE FUNCTION private.can_view_demand(p_demand_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.demand_requests dr
    where dr.id = p_demand_id
      and dr.user_id = (select auth.uid())
  ) or exists (
    select 1
    from public.demand_matches dm
    join public.organization_members om
      on om.organization_id = dm.organization_id
    where dm.demand_id = p_demand_id
      and om.user_id = (select auth.uid())
  );
$function$
;

CREATE OR REPLACE FUNCTION private.cancel_trade_agreement(p_agreement_id uuid, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_role text;
  v_note text := coalesce(btrim(p_note), '');
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'trade-invalid-note';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-agreement-not-found';
  end if;

  if v_user_id = v_agreement.buyer_user_id
     and v_agreement.status in ('awaiting_supplier', 'awaiting_buyer') then
    update public.trade_agreements
      set status = 'buyer_cancelled',
          buyer_note = v_note,
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_agreement.supplier_organization_id
    and om.user_id = v_user_id;

  if v_role in ('owner', 'admin', 'manager')
     and v_agreement.status = 'awaiting_buyer' then
    update public.trade_agreements
      set status = 'supplier_cancelled',
          supplier_note = v_note,
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  raise exception 'trade-cannot-cancel-current-state';
end;
$function$
;

CREATE OR REPLACE FUNCTION private.confirm_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_order_id uuid;
  v_order_number text;
  v_order_total numeric(14,2);
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.status <> 'awaiting_buyer' then
    raise exception 'trade-not-awaiting-buyer';
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
    and organization_id = v_agreement.supplier_organization_id
  for update;

  if not found then
    raise exception 'trade-listing-missing';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand < v_reserved or v_listing.available_quantity < v_reserved then
    raise exception 'trade-reservation-no-longer-covered';
  end if;

  v_order_number :=
    'ORD-' || upper(substr(replace(v_agreement.id::text, '-', ''), 1, 12));
  v_order_total := round(v_agreement.quantity * v_agreement.unit_price, 2);

  insert into public.orders (
    organization_id,
    order_number,
    customer_id,
    status,
    payment_status,
    currency,
    total_amount,
    notes,
    trade_agreement_id
  )
  values (
    v_agreement.supplier_organization_id,
    v_order_number,
    null,
    'confirmed',
    'unpaid',
    v_agreement.currency,
    v_order_total,
    left(
      'Created automatically from XiAV Trade Network agreement ' ||
      v_agreement.agreement_number ||
      '. Buyer contact details remain private; coordinate fulfilment through the Trade Network.',
      4000
    ),
    v_agreement.id
  )
  returning id into v_order_id;

  -- line_total is GENERATED ALWAYS from quantity * unit_price.
  insert into public.order_items (
    organization_id,
    order_id,
    product_id,
    product_name_snapshot,
    quantity,
    unit_price
  )
  values (
    v_agreement.supplier_organization_id,
    v_order_id,
    v_listing.product_id,
    v_agreement.product_name_snapshot,
    v_agreement.quantity,
    v_agreement.unit_price
  );

  update public.trade_agreements
    set status = 'confirmed',
        order_number = v_order_number,
        buyer_confirmed_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  update public.demand_requests
    set status = 'closed',
        updated_at = now()
  where id = v_agreement.demand_id;

  return p_agreement_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.confirm_trade_receipt(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_on_hand numeric(14,3);
  v_reserved_others numeric(14,3);
  v_new_available numeric(14,3);
  v_order_id uuid;
  v_order_status text;
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_agreement.status <> 'dispatched' then
    raise exception 'trade-not-dispatched';
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
    and organization_id = v_agreement.supplier_organization_id
  for update;

  if not found then
    raise exception 'trade-listing-missing';
  end if;

  select o.id, o.status
    into v_order_id, v_order_status
  from public.orders o
  where o.trade_agreement_id = v_agreement.id
    and o.organization_id = v_agreement.supplier_organization_id
  for update;

  if not found or v_order_status <> 'confirmed' then
    raise exception 'trade-order-missing-or-invalid';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved_others
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.id <> v_agreement.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand < v_agreement.quantity
     or v_listing.available_quantity < v_agreement.quantity
     or (v_on_hand - v_agreement.quantity) < v_reserved_others then
    raise exception 'trade-reserved-stock-changed';
  end if;

  v_new_available := greatest(0, v_listing.available_quantity - v_agreement.quantity);
  if v_new_available < v_reserved_others then
    raise exception 'trade-listing-reservation-conflict';
  end if;

  update public.business_supply_listings
    set available_quantity = v_new_available,
        minimum_order_quantity = case
          when v_new_available > 0 then least(minimum_order_quantity, v_new_available)
          else minimum_order_quantity
        end,
        is_active = (v_new_available > 0),
        updated_at = now()
  where id = v_listing.id;

  update public.trade_agreements
    set status = 'completed',
        received_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  -- Only receipt confirmation completes the ordinary supplier-side sales order.
  update public.orders
    set status = 'fulfilled',
        updated_at = now()
  where id = v_order_id
    and organization_id = v_agreement.supplier_organization_id;

  insert into public.stock_movements (
    organization_id, product_id, movement_type, quantity_delta, note, recorded_by
  )
  values (
    v_listing.organization_id,
    v_listing.product_id,
    'sale',
    -v_agreement.quantity,
    left('XiAV trade ' || v_agreement.agreement_number ||
      ' received and confirmed by buyer; supplier order ' ||
      coalesce(v_agreement.order_number, 'not available') || '.', 1000),
    v_user_id
  );

  return p_agreement_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.create_demand_matches()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_listing_id uuid;
begin
  for v_listing_id in
    select l.id
    from public.business_supply_listings l
    join public.business_network_profiles bp
      on bp.organization_id = l.organization_id
    where l.is_active is true
      and bp.is_published is true
      and bp.accepts_demand is true
    order by l.created_at asc, l.id
  loop
    perform private.match_demand_to_listing(new.id, v_listing_id);
  end loop;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.dispatch_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-not-confirmed';
  end if;
  if v_agreement.status <> 'confirmed' then
    raise exception 'trade-not-confirmed';
  end if;

  if not exists (
    select 1
    from public.organization_members om
    where om.organization_id = v_agreement.supplier_organization_id
      and om.user_id = v_user_id
      and om.role in ('owner', 'admin', 'manager')
  ) then
    raise exception 'trade-supplier-manager-required';
  end if;

  update public.trade_agreements
    set status = 'dispatched',
        dispatched_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  return p_agreement_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_business_supply_listing_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_recorded_stock numeric(14,3);
begin
  if new.is_active is not true then
    return new;
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if new.available_quantity <= 0
     or new.available_quantity > greatest(v_recorded_stock, 0) then
    raise exception
      'Active supply must be positive and cannot exceed recorded inventory.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_storefront_order_request_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.request_key is distinct from old.request_key
     or new.request_number is distinct from old.request_number
     or new.customer_name is distinct from old.customer_name
     or new.customer_phone is distinct from old.customer_phone
     or new.customer_note is distinct from old.customer_note
     or new.items is distinct from old.items
     or new.estimated_total is distinct from old.estimated_total
     or new.currency is distinct from old.currency
     or new.created_at is distinct from old.created_at then
    raise exception 'Customer request details are immutable.' using errcode = '42501';
  end if;

  if old.status <> 'new' then
    raise exception 'Only a new customer request can be changed.' using errcode = '22023';
  end if;

  if new.status = 'declined' and new.order_id is null then
    null;
  elsif new.status = 'converted' and new.order_id is not null and exists (
    select 1
    from public.orders o
    where o.id = new.order_id
      and o.organization_id = new.organization_id
      and o.request_key = new.id
  ) then
    null;
  else
    raise exception 'The requested status transition is not valid.' using errcode = '22023';
  end if;

  new.updated_at := now();
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_supplier_offer_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_available_quantity numeric(14,3);
  v_minimum_order_quantity numeric(14,3);
  v_currency character(3);
begin
  select
    greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    ),
    l.minimum_order_quantity,
    l.currency
  into
    v_available_quantity,
    v_minimum_order_quantity,
    v_currency
  from public.demand_matches dm
  join public.business_supply_listings l
    on l.id = dm.listing_id
   and l.organization_id = dm.organization_id
  join public.demand_requests dr
    on dr.id = dm.demand_id
  where dm.id = new.demand_match_id
    and dm.demand_id = new.demand_id
    and dm.listing_id = new.listing_id
    and dm.organization_id = new.organization_id
    and l.is_active is true
    and dr.status = 'open';

  if not found then
    raise exception 'This supplier match is no longer available.'
      using errcode = '22023';
  end if;

  if v_available_quantity <= 0
     or new.offered_quantity > v_available_quantity then
    raise exception 'The offer quantity exceeds unreserved supply.'
      using errcode = '22023';
  end if;

  if new.offered_quantity < v_minimum_order_quantity then
    raise exception 'The offer quantity is below the supplier minimum order quantity.'
      using errcode = '22023';
  end if;

  if new.currency <> v_currency then
    raise exception 'The offer currency must match the supply listing currency.'
      using errcode = '22023';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.guard_trade_reserved_stock_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
begin
  if new.quantity_delta >= 0 then
    return new;
  end if;

  perform 1
  from public.business_supply_listings l
  where l.organization_id = new.organization_id
    and l.product_id = new.product_id
  for update;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if v_on_hand + new.quantity_delta < 0 then
    raise exception 'This stock movement would make recorded inventory negative.'
      using errcode = '23514';
  end if;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  join public.business_supply_listings l
    on l.id = ta.listing_id
  where l.organization_id = new.organization_id
    and l.product_id = new.product_id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  if v_on_hand + new.quantity_delta < v_reserved then
    raise exception 'This stock is reserved for an accepted XiAV trade agreement.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.is_demand_owner(p_demand_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.demand_requests dr
    where dr.id = p_demand_id
      and dr.user_id = (select auth.uid())
  );
$function$
;

CREATE OR REPLACE FUNCTION private.is_network_workspace_member(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff', 'viewer')
  );
$function$
;

CREATE OR REPLACE FUNCTION private.match_demand_to_listing(p_demand_id uuid, p_listing_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_demand public.demand_requests%rowtype;
  v_listing record;
  v_score integer;
  v_reasons text[];
  v_match_count integer;
begin
  select *
    into v_demand
  from public.demand_requests dr
  where dr.id = p_demand_id
    and dr.status = 'open';

  if not found then
    return;
  end if;

  select
    l.id as listing_id,
    l.organization_id,
    l.product_name,
    l.product_category,
    l.product_unit,
    greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    )::numeric(14,3) as available_quantity,
    l.minimum_order_quantity,
    l.asking_price,
    l.currency,
    l.lead_time_days,
    bp.public_name,
    bp.country_code,
    bp.district,
    bp.city,
    bp.about
  into v_listing
  from public.business_supply_listings l
  join public.business_network_profiles bp
    on bp.organization_id = l.organization_id
  where l.id = p_listing_id
    and l.is_active is true
    and bp.is_published is true
    and bp.accepts_demand is true
    and l.currency = v_demand.currency
    and lower(btrim(l.product_unit)) = lower(btrim(v_demand.unit))
    and greatest(
      0,
      l.available_quantity - coalesce((
        select sum(ta.quantity)
        from public.trade_agreements ta
        where ta.listing_id = l.id
          and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched')
      ), 0)
    ) > 0
    and (
      (
        nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(l.product_category)) = lower(btrim(v_demand.category))
      )
      or lower(l.product_name) like '%' || lower(v_demand.title) || '%'
      or lower(v_demand.title) like '%' || lower(l.product_name) || '%'
      or (
        nullif(btrim(v_demand.category), '') is not null
        and lower(l.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
      )
    )
    and not exists (
      select 1
      from public.organization_members own_member
      where own_member.organization_id = l.organization_id
        and own_member.user_id = v_demand.user_id
    );

  if not found then
    return;
  end if;

  v_score := least(100,
    (case
      when nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(v_listing.product_category)) = lower(btrim(v_demand.category))
        then 30 else 0 end)
    +
    (case
      when lower(v_listing.product_name) like '%' || lower(v_demand.title) || '%'
        or lower(v_demand.title) like '%' || lower(v_listing.product_name) || '%'
        or (
          nullif(btrim(v_demand.category), '') is not null
          and lower(v_listing.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
        )
        then 20 else 0 end)
    +
    (case when v_listing.available_quantity >= v_demand.quantity then 20 else 5 end)
    +
    (case when v_listing.minimum_order_quantity <= v_demand.quantity then 5 else 0 end)
    +
    (case
      when v_demand.max_unit_price is null
        or v_listing.asking_price <= v_demand.max_unit_price
        then 15 else 0 end)
    +
    (case when lower(v_listing.city) = lower(v_demand.city) then 10 else 0 end)
    +
    (case when lower(v_listing.district) = lower(v_demand.district) then 7 else 0 end)
    +
    (case when v_listing.country_code = v_demand.country_code then 3 else 0 end)
  );

  if v_score < 25 then
    return;
  end if;

  select count(*)::integer
    into v_match_count
  from public.demand_matches dm
  where dm.demand_id = v_demand.id;

  if v_match_count >= 15 then
    return;
  end if;

  v_reasons := array_remove(array[
    case
      when nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(v_listing.product_category)) = lower(btrim(v_demand.category))
        then 'Product category matches'
    end,
    case
      when lower(v_listing.product_name) like '%' || lower(v_demand.title) || '%'
        or lower(v_demand.title) like '%' || lower(v_listing.product_name) || '%'
        or (
          nullif(btrim(v_demand.category), '') is not null
          and lower(v_listing.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
        )
        then 'Product name matches your request'
    end,
    'Unit matches your request',
    case
      when v_listing.available_quantity >= v_demand.quantity
        then 'Unreserved listed quantity covers your request'
      else 'Supplier may be able to fulfil part of your quantity'
    end,
    case
      when v_listing.minimum_order_quantity <= v_demand.quantity
        then 'Your requested quantity meets the supplier minimum'
      else 'Supplier minimum order is higher than your requested quantity'
    end,
    case
      when v_demand.max_unit_price is null
        or v_listing.asking_price <= v_demand.max_unit_price
        then 'Listed price is within your budget'
      else 'Listed price is above your budget'
    end,
    case when lower(v_listing.city) = lower(v_demand.city) then 'Same city' end,
    case when lower(v_listing.district) = lower(v_demand.district) then 'Same district' end,
    case when v_listing.country_code = v_demand.country_code then 'Same country' end
  ]::text[], null);

  insert into public.demand_matches (
    demand_id, listing_id, organization_id, match_score, match_reasons
  )
  values (
    v_demand.id, v_listing.listing_id, v_listing.organization_id,
    v_score, v_reasons
  )
  on conflict (demand_id, listing_id) do nothing;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.match_open_demands_after_listing_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_demand_id uuid;
begin
  if new.is_active is true then
    for v_demand_id in
      select dr.id
      from public.demand_requests dr
      where dr.status = 'open'
      order by dr.created_at desc, dr.id
    loop
      perform private.match_demand_to_listing(v_demand_id, new.id);
    end loop;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.match_open_demands_after_profile_publish()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_listing_id uuid;
begin
  if new.is_published is true and new.accepts_demand is true then
    for v_listing_id in
      select l.id
      from public.business_supply_listings l
      where l.organization_id = new.organization_id
        and l.is_active is true
      order by l.created_at asc, l.id
    loop
      perform private.match_open_demands_after_profile_publish_match(v_listing_id);
    end loop;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.match_open_demands_after_profile_publish_match(p_listing_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_demand_id uuid;
begin
  for v_demand_id in
    select dr.id
    from public.demand_requests dr
    where dr.status = 'open'
    order by dr.created_at desc, dr.id
  loop
    perform private.match_demand_to_listing(v_demand_id, p_listing_id);
  end loop;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.notify_buyer_of_supplier_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION private.notify_supplier_of_new_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION private.notify_trade_agreement_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_business_name text;
  v_message text;
begin
  select bp.public_name
    into v_business_name
  from public.business_network_profiles bp
  where bp.organization_id = new.supplier_organization_id;

  if tg_op = 'INSERT' then
    v_message := left(
      'The buyer selected your quotation for ' || new.quantity::text || ' ' ||
      new.unit || ' of ' || new.product_name_snapshot || ' at ' ||
      new.unit_price::text || ' ' || new.currency || ' per unit. Review and accept or decline.',
      500
    );

    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'A buyer selected your quotation',
      v_message, new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

    return new;
  end if;

  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status = 'awaiting_buyer' then
    v_message := left(
      coalesce(v_business_name, 'The supplier') ||
      ' accepted your quotation for ' || new.quantity::text || ' ' ||
      new.unit || ' of ' || new.product_name_snapshot ||
      '. Confirm the order to complete the agreement.',
      500
    );
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier accepted your quotation',
      v_message, new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'supplier_declined' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier declined the quotation request',
      left(coalesce(v_business_name, 'The supplier') || ' cannot accept this quotation. You can select another available offer.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'confirmed' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer confirmed the trade agreement',
      left('Agreement ' || new.agreement_number || ' is confirmed. The agreed quantity is reserved. Mark dispatch only after the goods leave your control.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'dispatched' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier marked the goods as dispatched',
      left('The supplier marked agreement ' || new.agreement_number || ' as dispatched. Confirm receipt only after the goods have physically arrived.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );

  elsif new.status = 'completed' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer confirmed receipt of the goods',
      left('Agreement ' || new.agreement_number || ' is complete. XiAV recorded the stock deduction for ' || new.quantity::text || ' ' || new.unit || '.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'buyer_cancelled' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    )
    select
      om.user_id, 'trade_agreement_update', 'Buyer cancelled the trade request',
      left('The buyer cancelled agreement ' || new.agreement_number || '. Any held supply is now available again.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    from public.organization_members om
    where om.organization_id = new.supplier_organization_id
      and om.role in ('owner', 'admin', 'manager', 'staff');

  elsif new.status = 'supplier_cancelled' then
    insert into public.network_notifications (
      recipient_user_id, event_type, title, message, demand_id,
      match_id, offer_id, trade_agreement_id
    ) values (
      new.buyer_user_id, 'trade_agreement_update', 'Supplier cancelled the accepted quotation',
      left(coalesce(v_business_name, 'The supplier') || ' cancelled agreement ' || new.agreement_number || '. You may choose another available supplier.', 500),
      new.demand_id, new.demand_match_id, new.offer_id, new.id
    );
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.prepare_storefront_order_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_currency char(3);
  v_existing public.storefront_order_requests%rowtype;
  v_line jsonb;
  v_product_id uuid;
  v_quantity numeric;
  v_product_name text;
  v_product_unit text;
  v_unit_price numeric(14,2);
  v_line_total numeric(14,2);
  v_total numeric(14,2) := 0;
  v_items jsonb := '[]'::jsonb;
  v_seen_product_ids uuid[] := array[]::uuid[];
begin
  if new.request_key is null then
    raise exception 'A request key is required.' using errcode = '22023';
  end if;

  -- Keep only data that the business is entitled to see and contact.
  new.customer_name := btrim(coalesce(new.customer_name, ''));
  new.customer_phone := regexp_replace(coalesce(new.customer_phone, ''), '[^0-9]', '', 'g');
  new.customer_note := btrim(coalesce(new.customer_note, ''));

  if char_length(new.customer_name) < 2 or char_length(new.customer_name) > 120 then
    raise exception 'Enter a name between 2 and 120 characters.' using errcode = '22023';
  end if;
  if char_length(new.customer_phone) < 8 or char_length(new.customer_phone) > 15 then
    raise exception 'Enter a valid phone number with country code.' using errcode = '22023';
  end if;
  if char_length(new.customer_note) > 1000 then
    raise exception 'The customer note is too long.' using errcode = '22023';
  end if;
  if new.items is null or jsonb_typeof(new.items) is distinct from 'array'
     or jsonb_array_length(new.items) < 1 or jsonb_array_length(new.items) > 50 then
    raise exception 'Choose between 1 and 50 products.' using errcode = '22023';
  end if;

  select sf.currency into v_currency
  from public.storefront_settings sf
  where sf.organization_id = new.organization_id
    and sf.is_published is true;

  if not found then
    raise exception 'This storefront is not available for orders.' using errcode = '22023';
  end if;

  -- Idempotency check before enforcing rate limits. The same retry key must
  -- continue to work even if the first submission already reached the limit.
  select r.* into v_existing
  from public.storefront_order_requests r
  where r.organization_id = new.organization_id
    and r.request_key = new.request_key;

  if found then
    new.id := v_existing.id;
    new.request_number := v_existing.request_number;
    new.customer_name := v_existing.customer_name;
    new.customer_phone := v_existing.customer_phone;
    new.customer_note := v_existing.customer_note;
    new.items := v_existing.items;
    new.estimated_total := v_existing.estimated_total;
    new.currency := v_existing.currency;
    new.status := v_existing.status;
    new.order_id := v_existing.order_id;
    new.created_at := v_existing.created_at;
    new.updated_at := v_existing.updated_at;
    return new;
  end if;

  -- Serialise each store's inbound requests before checking shared rate limits.
  perform pg_advisory_xact_lock(
    hashtextextended('xiav-storefront:' || new.organization_id::text, 0)
  );

  -- Recheck after acquiring the lock so simultaneous retries remain idempotent.
  select r.* into v_existing
  from public.storefront_order_requests r
  where r.organization_id = new.organization_id
    and r.request_key = new.request_key;

  if found then
    new.id := v_existing.id;
    new.request_number := v_existing.request_number;
    new.customer_name := v_existing.customer_name;
    new.customer_phone := v_existing.customer_phone;
    new.customer_note := v_existing.customer_note;
    new.items := v_existing.items;
    new.estimated_total := v_existing.estimated_total;
    new.currency := v_existing.currency;
    new.status := v_existing.status;
    new.order_id := v_existing.order_id;
    new.created_at := v_existing.created_at;
    new.updated_at := v_existing.updated_at;
    return new;
  end if;

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = new.organization_id
      and r.customer_phone = new.customer_phone
      and r.created_at > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'Too many requests from this phone. Please try again later.' using errcode = 'P0001';
  end if;

  if (
    select count(*)
    from public.storefront_order_requests r
    where r.organization_id = new.organization_id
      and r.created_at > now() - interval '10 minutes'
  ) >= 60 then
    raise exception 'This store is receiving many requests. Please try again later.' using errcode = 'P0001';
  end if;

  for v_line in
    select value from jsonb_array_elements(new.items) as entries(value)
  loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or jsonb_typeof(v_line -> 'product_id') is distinct from 'string'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number' then
      raise exception 'Each product line needs a valid product and quantity.' using errcode = '22023';
    end if;

    begin
      v_product_id := (v_line ->> 'product_id')::uuid;
      v_quantity := (v_line ->> 'quantity')::numeric;
    exception when others then
      raise exception 'A product or quantity is invalid.' using errcode = '22023';
    end;

    if v_product_id = any(v_seen_product_ids) then
      raise exception 'Each product should appear only once in the request.' using errcode = '22023';
    end if;
    v_seen_product_ids := array_append(v_seen_product_ids, v_product_id);

    if v_quantity <= 0 or v_quantity > 1000000
       or round(v_quantity, 3) <> v_quantity then
      raise exception 'Quantities must be positive and have at most three decimal places.' using errcode = '22023';
    end if;

    select p.name, p.unit, p.selling_price
      into v_product_name, v_product_unit, v_unit_price
    from public.products p
    where p.id = v_product_id
      and p.organization_id = new.organization_id
      and p.is_active is true;

    if not found then
      raise exception 'A selected product is no longer available.' using errcode = '22023';
    end if;

    v_line_total := round(v_quantity * v_unit_price, 2);
    v_total := round(v_total + v_line_total, 2);
    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'product_name', v_product_name,
        'unit', v_product_unit,
        'quantity', v_quantity,
        'unit_price', v_unit_price,
        'line_total', v_line_total
      )
    );
  end loop;

  new.id := coalesce(new.id, gen_random_uuid());
  new.request_number := 'REQ-' || upper(substr(replace(new.request_key::text, '-', ''), 1, 10));
  new.items := v_items;
  new.estimated_total := v_total;
  new.currency := v_currency;
  new.status := 'new';
  new.order_id := null;
  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.reconcile_network_listing_after_stock_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    perform private.reconcile_network_listing_stock(old.organization_id, old.product_id);
    return old;
  end if;

  perform private.reconcile_network_listing_stock(new.organization_id, new.product_id);

  if tg_op = 'UPDATE'
     and (
       old.organization_id is distinct from new.organization_id
       or old.product_id is distinct from new.product_id
     ) then
    perform private.reconcile_network_listing_stock(old.organization_id, old.product_id);
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.reconcile_network_listing_stock(p_organization_id uuid, p_product_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_recorded_stock numeric(14,3);
begin
  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = p_organization_id
    and sm.product_id = p_product_id;

  if v_recorded_stock <= 0 then
    update public.business_supply_listings l
      set available_quantity = 0,
          is_active = false,
          updated_at = now()
    where l.organization_id = p_organization_id
      and l.product_id = p_product_id;
  else
    update public.business_supply_listings l
      set available_quantity = least(l.available_quantity, v_recorded_stock),
          minimum_order_quantity = least(l.minimum_order_quantity, v_recorded_stock),
          updated_at = now()
    where l.organization_id = p_organization_id
      and l.product_id = p_product_id
      and l.available_quantity > v_recorded_stock;
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.refresh_network_listing_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.name is distinct from old.name
     or new.category is distinct from old.category
     or new.unit is distinct from old.unit
     or new.is_active is distinct from old.is_active then
    update public.business_supply_listings l
      set product_name = new.name,
          product_category = coalesce(new.category, ''),
          product_unit = new.unit,
          is_active = l.is_active and new.is_active,
          updated_at = now()
    where l.product_id = new.id
      and l.organization_id = new.organization_id;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.respond_trade_agreement(p_agreement_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_agreement public.trade_agreements%rowtype;
  v_listing public.business_supply_listings%rowtype;
  v_role text;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_free numeric(14,3);
  v_note text := coalesce(btrim(p_note), '');
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;
  if p_accept is null or char_length(v_note) > 500 then
    raise exception 'trade-invalid-response';
  end if;

  select * into v_agreement
  from public.trade_agreements
  where id = p_agreement_id
  for update;

  if not found then
    raise exception 'trade-not-awaiting-supplier';
  end if;
  if v_agreement.status <> 'awaiting_supplier' then
    raise exception 'trade-not-awaiting-supplier';
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_agreement.supplier_organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager') then
    raise exception 'trade-supplier-manager-required';
  end if;

  if p_accept is false then
    update public.trade_agreements
      set status = 'supplier_declined',
          supplier_note = v_note,
          supplier_responded_at = now(),
          updated_at = now()
    where id = p_agreement_id;
    return p_agreement_id;
  end if;

  select * into v_listing
  from public.business_supply_listings
  where id = v_agreement.listing_id
    and organization_id = v_agreement.supplier_organization_id
  for update;

  if not found or v_listing.is_active is not true then
    raise exception 'trade-supply-no-longer-active';
  end if;

  if not exists (
    select 1 from public.business_network_profiles bp
    where bp.organization_id = v_agreement.supplier_organization_id
      and bp.is_published is true
      and bp.accepts_demand is true
  ) then
    raise exception 'trade-supplier-paused';
  end if;

  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_on_hand
  from public.stock_movements sm
  where sm.organization_id = v_listing.organization_id
    and sm.product_id = v_listing.product_id;

  select coalesce(sum(ta.quantity), 0)::numeric(14,3)
    into v_reserved
  from public.trade_agreements ta
  where ta.listing_id = v_listing.id
    and ta.status in ('awaiting_buyer', 'confirmed', 'dispatched');

  v_free := least(v_listing.available_quantity, greatest(v_on_hand, 0)) - v_reserved;
  if v_free < v_agreement.quantity or v_on_hand - v_reserved < v_agreement.quantity then
    raise exception 'trade-stock-insufficient';
  end if;

  update public.trade_agreements
    set status = 'awaiting_buyer',
        supplier_note = v_note,
        supplier_responded_at = now(),
        updated_at = now()
  where id = p_agreement_id;

  return p_agreement_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.select_trade_offer(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_offer record;
  v_agreement_id uuid;
begin
  if v_user_id is null then
    raise exception 'trade-auth-required';
  end if;

  select
    so.id as offer_id,
    so.demand_match_id,
    so.demand_id,
    so.listing_id,
    so.organization_id,
    so.offered_quantity,
    so.unit_price,
    so.currency,
    so.lead_time_days,
    so.status as offer_status,
    dr.user_id as buyer_user_id,
    dr.status as demand_status,
    dr.unit as demand_unit,
    l.product_name,
    l.product_unit,
    l.is_active as listing_active,
    bp.is_published,
    bp.accepts_demand
  into v_offer
  from public.supplier_offers so
  join public.demand_matches dm
    on dm.id = so.demand_match_id
   and dm.demand_id = so.demand_id
   and dm.listing_id = so.listing_id
   and dm.organization_id = so.organization_id
  join public.demand_requests dr
    on dr.id = so.demand_id
  join public.business_supply_listings l
    on l.id = so.listing_id
   and l.organization_id = so.organization_id
  join public.business_network_profiles bp
    on bp.organization_id = so.organization_id
  where so.id = p_offer_id
  for update of so, dr;

  if not found then
    raise exception 'trade-offer-unavailable';
  end if;
  if v_offer.offer_status <> 'sent' then
    raise exception 'trade-offer-unavailable';
  end if;
  if v_offer.buyer_user_id <> v_user_id then
    raise exception 'trade-buyer-only';
  end if;
  if v_offer.demand_status <> 'open' then
    raise exception 'trade-demand-closed';
  end if;
  if v_offer.listing_active is not true
     or v_offer.is_published is not true
     or v_offer.accepts_demand is not true then
    raise exception 'trade-supplier-unavailable';
  end if;
  if v_offer.demand_unit is distinct from v_offer.product_unit then
    raise exception 'trade-unit-mismatch';
  end if;
  if exists (
    select 1
    from public.organization_members om
    where om.organization_id = v_offer.organization_id
      and om.user_id = v_user_id
  ) then
    raise exception 'trade-own-business-match';
  end if;
  if exists (
    select 1
    from public.trade_agreements ta
    where ta.demand_id = v_offer.demand_id
      and ta.status in ('awaiting_supplier', 'awaiting_buyer', 'confirmed', 'dispatched')
  ) then
    raise exception 'trade-demand-already-selected';
  end if;

  insert into public.trade_agreements (
    demand_id, demand_match_id, offer_id, listing_id,
    buyer_user_id, supplier_organization_id, product_name_snapshot,
    quantity, unit, unit_price, currency, lead_time_days, status
  )
  values (
    v_offer.demand_id, v_offer.demand_match_id, v_offer.offer_id,
    v_offer.listing_id, v_user_id, v_offer.organization_id,
    v_offer.product_name, v_offer.offered_quantity,
    v_offer.demand_unit, v_offer.unit_price, v_offer.currency,
    v_offer.lead_time_days, 'awaiting_supplier'
  )
  returning id into v_agreement_id;

  return v_agreement_id;
exception
  when unique_violation then
    raise exception 'trade-demand-already-selected';
end;
$function$
;

CREATE OR REPLACE FUNCTION private.sync_network_listing_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name text;
  v_category text;
  v_unit text;
begin
  select p.name, coalesce(p.category, ''), p.unit
    into v_name, v_category, v_unit
  from public.products p
  where p.id = new.product_id
    and p.organization_id = new.organization_id
    and p.is_active is true;

  if not found then
    raise exception 'Choose an active product from this business.' using errcode = '22023';
  end if;

  new.product_name := v_name;
  new.product_category := v_category;
  new.product_unit := v_unit;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_trade_agreement(p_agreement_id uuid, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.cancel_trade_agreement(p_agreement_id, p_note);
$function$
;

CREATE OR REPLACE FUNCTION public.confirm_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.confirm_trade_agreement(p_agreement_id);
$function$
;

CREATE OR REPLACE FUNCTION public.confirm_trade_receipt(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.confirm_trade_receipt(p_agreement_id);
$function$
;

CREATE OR REPLACE FUNCTION public.create_order(p_organization_id uuid, p_request_key uuid, p_customer_id uuid, p_lines jsonb, p_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_role text;
  v_currency char(3);
  v_order_id uuid;
  v_order_number text;
  v_total_amount numeric(14,2) := 0;
  v_item_count integer := 0;
  v_line jsonb;
  v_product_id uuid;
  v_quantity numeric;
  v_product_name text;
  v_unit_price numeric(14,2);
  v_prepared_lines jsonb := '[]'::jsonb;
  v_prepared_line jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to create an order.' using errcode = '28000';
  end if;
  if p_organization_id is null or p_request_key is null then
    raise exception 'The workspace and request key are required.' using errcode = '22023';
  end if;
  if p_notes is not null and char_length(p_notes) > 4000 then
    raise exception 'Order notes are too long.' using errcode = '22023';
  end if;

  select om.role, org.default_currency
    into v_role, v_currency
  from public.organization_members as om
  join public.organizations as org on org.id = om.organization_id
  where om.organization_id = p_organization_id
    and om.user_id = v_user_id;

  if not found or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to create orders in this workspace.' using errcode = '42501';
  end if;

  -- Check the JSON type before calling jsonb_array_length; malformed RPC
  -- payloads must return a controlled validation error rather than a DB error.
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Order lines must be a JSON array.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 50 then
    raise exception 'An order must contain between 1 and 50 product lines.' using errcode = '22023';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers as c
    where c.id = p_customer_id
      and c.organization_id = p_organization_id
      and c.is_active = true
  ) then
    raise exception 'Choose an active customer from this workspace.' using errcode = '22023';
  end if;

  for v_line in
    select value from jsonb_array_elements(p_lines) as entries(value)
  loop
    if jsonb_typeof(v_line) is distinct from 'object'
       or jsonb_typeof(v_line -> 'product_id') is distinct from 'string'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number' then
      raise exception 'Each order line needs a product and numeric quantity.' using errcode = '22023';
    end if;

    begin
      v_product_id := (v_line ->> 'product_id')::uuid;
      v_quantity := (v_line ->> 'quantity')::numeric;
    exception when others then
      raise exception 'Each order line needs a valid product and quantity.' using errcode = '22023';
    end;

    if v_quantity <= 0
       or v_quantity > 1000000000
       or round(v_quantity, 3) <> v_quantity then
      raise exception 'Quantities must be positive and have no more than three decimal places.' using errcode = '22023';
    end if;

    select p.name, p.selling_price
      into v_product_name, v_unit_price
    from public.products as p
    where p.id = v_product_id
      and p.organization_id = p_organization_id
      and p.is_active = true;

    if not found then
      raise exception 'One of the selected products is not active in this workspace.' using errcode = '22023';
    end if;

    v_total_amount := v_total_amount + round(v_quantity * v_unit_price, 2);
    v_prepared_lines := v_prepared_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'product_name_snapshot', v_product_name,
        'quantity', v_quantity,
        'unit_price', v_unit_price
      )
    );
    v_item_count := v_item_count + 1;
  end loop;

  v_order_id := gen_random_uuid();
  v_order_number := 'ORD-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 10));

  insert into public.orders (
    id, organization_id, order_number, customer_id, status,
    payment_status, currency, total_amount, notes, request_key
  )
  values (
    v_order_id, p_organization_id, v_order_number, p_customer_id, 'draft',
    'unpaid', v_currency, v_total_amount, nullif(btrim(p_notes), ''), p_request_key
  )
  on conflict (organization_id, request_key) where request_key is not null
  do nothing
  returning id, order_number into v_order_id, v_order_number;

  if v_order_id is null then
    select o.id, o.order_number, o.total_amount
      into v_order_id, v_order_number, v_total_amount
    from public.orders as o
    where o.organization_id = p_organization_id
      and o.request_key = p_request_key;

    if not found then
      raise exception 'The order could not be created. Please try again.' using errcode = 'P0001';
    end if;

    return jsonb_build_object(
      'order_id', v_order_id, 'order_number', v_order_number, 'status', 'draft',
      'total_amount', v_total_amount, 'currency', v_currency,
      'item_count', null, 'created', false
    );
  end if;

  for v_prepared_line in
    select value from jsonb_array_elements(v_prepared_lines) as prepared(value)
  loop
    insert into public.order_items (
      organization_id, order_id, product_id, product_name_snapshot, quantity, unit_price
    )
    values (
      p_organization_id,
      v_order_id,
      (v_prepared_line ->> 'product_id')::uuid,
      v_prepared_line ->> 'product_name_snapshot',
      (v_prepared_line ->> 'quantity')::numeric,
      (v_prepared_line ->> 'unit_price')::numeric
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_number, 'status', 'draft',
    'total_amount', v_total_amount, 'currency', v_currency,
    'item_count', v_item_count, 'created', true
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.dispatch_trade_agreement(p_agreement_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.dispatch_trade_agreement(p_agreement_id);
$function$
;

CREATE OR REPLACE FUNCTION public.list_my_demand_requests()
 RETURNS TABLE(id uuid, title text, description text, category text, quantity numeric, unit text, max_unit_price numeric, currency character, country_code character, district text, city text, needed_by date, status text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select
    dr.id,
    dr.title,
    dr.description,
    dr.category,
    dr.quantity,
    dr.unit,
    dr.max_unit_price,
    dr.currency,
    dr.country_code,
    dr.district,
    dr.city,
    dr.needed_by,
    dr.status,
    dr.created_at
  from public.demand_requests dr
  where private.is_demand_owner(dr.id)
  order by dr.created_at desc
  limit 50;
$function$
;

CREATE OR REPLACE FUNCTION public.manage_storefront_order_request(p_request_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_request public.storefront_order_requests%rowtype;
  v_role text;
  v_customer_id uuid;
  v_order_result jsonb;
  v_order_id uuid;
  v_order_number text;
  v_lines jsonb;
  v_order_notes text;
begin
  if v_user_id is null then
    raise exception 'Sign in to manage customer requests.' using errcode = '28000';
  end if;
  if p_request_id is null or p_action is null or p_action not in ('accept', 'decline') then
    raise exception 'Choose a valid customer request action.' using errcode = '22023';
  end if;

  select r.* into v_request
  from public.storefront_order_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'That customer request could not be found.' using errcode = 'P0002';
  end if;

  select om.role into v_role
  from public.organization_members om
  where om.organization_id = v_request.organization_id
    and om.user_id = v_user_id;

  if v_role is null or v_role not in ('owner', 'admin', 'manager', 'staff') then
    raise exception 'You do not have permission to manage this customer request.' using errcode = '42501';
  end if;

  if p_action = 'decline' then
    if v_request.status = 'declined' then
      return jsonb_build_object('status', 'declined', 'request_number', v_request.request_number);
    end if;
    if v_request.status <> 'new' then
      raise exception 'A converted order request cannot be declined.' using errcode = '22023';
    end if;

    update public.storefront_order_requests
      set status = 'declined', updated_at = now()
    where id = v_request.id;

    return jsonb_build_object('status', 'declined', 'request_number', v_request.request_number);
  end if;

  if v_request.status = 'converted' then
    select o.order_number into v_order_number
    from public.orders o
    where o.id = v_request.order_id
      and o.organization_id = v_request.organization_id;
    return jsonb_build_object(
      'status', 'converted',
      'request_number', v_request.request_number,
      'order_id', v_request.order_id,
      'order_number', v_order_number,
      'created', false
    );
  end if;
  if v_request.status <> 'new' then
    raise exception 'This request was already declined.' using errcode = '22023';
  end if;

  -- Reuse the same customer record for repeat buyers where the phone matches.
  select c.id into v_customer_id
  from public.customers c
  where c.organization_id = v_request.organization_id
    and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_request.customer_phone
    and c.is_active is true
  order by c.created_at desc
  limit 1;

  if v_customer_id is null then
    insert into public.customers (
      organization_id, name, phone, is_active
    )
    values (
      v_request.organization_id, v_request.customer_name,
      v_request.customer_phone, true
    )
    returning id into v_customer_id;
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'product_id', line.value ->> 'product_id',
      'quantity', line.value -> 'quantity'
    )),
    '[]'::jsonb
  )
  into v_lines
  from jsonb_array_elements(v_request.items) as line(value);

  v_order_notes :=
    'Customer storefront request ' || v_request.request_number ||
    '. Customer phone: ' || v_request.customer_phone ||
    case when v_request.customer_note <> '' then '. Customer note: ' || v_request.customer_note else '' end;

  -- Recalculate prices and atomically create order and line items. No stock or
  -- payment is changed by the existing create_order function.
  v_order_result := public.create_order(
    v_request.organization_id,
    v_request.id,
    v_customer_id,
    v_lines,
    v_order_notes
  );

  v_order_id := (v_order_result ->> 'order_id')::uuid;
  v_order_number := v_order_result ->> 'order_number';

  update public.storefront_order_requests
    set status = 'converted', order_id = v_order_id, updated_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'status', 'converted',
    'request_number', v_request.request_number,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'created', coalesce((v_order_result ->> 'created')::boolean, false)
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.respond_trade_agreement(p_agreement_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.respond_trade_agreement(p_agreement_id, p_accept, p_note);
$function$
;

CREATE OR REPLACE FUNCTION public.select_trade_offer(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.select_trade_offer(p_offer_id);
$function$
;

CREATE OR REPLACE FUNCTION public.submit_storefront_order_request(p_store_slug text, p_request_key uuid, p_customer_name text, p_customer_phone text, p_customer_note text, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_organization_id uuid;
begin
  if p_request_key is null then
    raise exception 'A request key is required.' using errcode = '22023';
  end if;

  select sf.organization_id into v_organization_id
  from public.storefront_settings sf
  where sf.store_slug = lower(btrim(coalesce(p_store_slug, '')))
    and sf.is_published is true;

  if not found then
    raise exception 'This storefront is not available for orders.' using errcode = '22023';
  end if;

  insert into public.storefront_order_requests (
    organization_id, request_key, customer_name, customer_phone, customer_note, items
  )
  values (
    v_organization_id, p_request_key, p_customer_name, p_customer_phone,
    coalesce(p_customer_note, ''), p_lines
  )
  on conflict (organization_id, request_key) do nothing;

  return jsonb_build_object(
    'request_number',
    'REQ-' || upper(substr(replace(p_request_key::text, '-', ''), 1, 10)),
    'status',
    'new'
  );
end;
$function$
;

CREATE TRIGGER business_network_profile_match_open_demands AFTER INSERT OR UPDATE ON business_network_profiles FOR EACH ROW EXECUTE FUNCTION private.match_open_demands_after_profile_publish();

CREATE TRIGGER business_supply_listing_guard_stock BEFORE INSERT OR UPDATE OF organization_id, product_id, available_quantity, is_active ON business_supply_listings FOR EACH ROW EXECUTE FUNCTION private.guard_business_supply_listing_stock();

CREATE TRIGGER business_supply_listing_match_open_demands AFTER INSERT OR UPDATE ON business_supply_listings FOR EACH ROW EXECUTE FUNCTION private.match_open_demands_after_listing_change();

CREATE TRIGGER business_supply_listing_sync_product BEFORE INSERT OR UPDATE OF organization_id, product_id ON business_supply_listings FOR EACH ROW EXECUTE FUNCTION private.sync_network_listing_product();

CREATE TRIGGER demand_matches_notify_supplier AFTER INSERT ON demand_matches FOR EACH ROW EXECUTE FUNCTION private.notify_supplier_of_new_match();

CREATE TRIGGER demand_requests_create_matches AFTER INSERT ON demand_requests FOR EACH ROW EXECUTE FUNCTION private.create_demand_matches();

CREATE TRIGGER organizations_add_creator_owner AFTER INSERT ON organizations FOR EACH ROW EXECUTE FUNCTION private.add_organization_creator_as_owner();

CREATE TRIGGER products_refresh_network_listing AFTER UPDATE OF name, category, unit, is_active ON products FOR EACH ROW EXECUTE FUNCTION private.refresh_network_listing_product();

CREATE TRIGGER stock_movements_guard_trade_reservations BEFORE INSERT ON stock_movements FOR EACH ROW EXECUTE FUNCTION private.guard_trade_reserved_stock_movement();

CREATE TRIGGER stock_movements_reconcile_network_listing AFTER INSERT OR DELETE OR UPDATE ON stock_movements FOR EACH ROW EXECUTE FUNCTION private.reconcile_network_listing_after_stock_change();

CREATE TRIGGER storefront_order_requests_guard_update BEFORE UPDATE ON storefront_order_requests FOR EACH ROW EXECUTE FUNCTION private.guard_storefront_order_request_update();

CREATE TRIGGER storefront_order_requests_prepare_insert BEFORE INSERT ON storefront_order_requests FOR EACH ROW EXECUTE FUNCTION private.prepare_storefront_order_request();

CREATE TRIGGER supplier_offers_notify_buyer AFTER INSERT ON supplier_offers FOR EACH ROW EXECUTE FUNCTION private.notify_buyer_of_supplier_offer();

CREATE TRIGGER supplier_offers_validate_insert BEFORE INSERT ON supplier_offers FOR EACH ROW EXECUTE FUNCTION private.guard_supplier_offer_insert();

CREATE TRIGGER trade_agreements_notify_status AFTER INSERT OR UPDATE OF status ON trade_agreements FOR EACH ROW EXECUTE FUNCTION private.notify_trade_agreement_status();

create policy "audit_events_select_member" on "public"."audit_events" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = audit_events.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));

create policy "business_network_profiles_authenticated_read" on "public"."business_network_profiles" for SELECT to "authenticated" using (((is_published IS TRUE) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_network_profiles.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));

create policy "business_network_profiles_managers_insert" on "public"."business_network_profiles" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_network_profiles.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "business_network_profiles_managers_update" on "public"."business_network_profiles" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_network_profiles.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_network_profiles.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "business_network_profiles_public_read" on "public"."business_network_profiles" for SELECT to "anon" using ((is_published IS TRUE));

create policy "business_supply_listings_authenticated_read" on "public"."business_supply_listings" for SELECT to "authenticated" using ((((is_active IS TRUE) AND (EXISTS ( SELECT 1
   FROM business_network_profiles bp
  WHERE ((bp.organization_id = business_supply_listings.organization_id) AND (bp.is_published IS TRUE) AND (bp.accepts_demand IS TRUE))))) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_supply_listings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));

create policy "business_supply_listings_managers_insert" on "public"."business_supply_listings" for INSERT to "authenticated" with check (((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_supply_listings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = business_supply_listings.product_id) AND (p.organization_id = business_supply_listings.organization_id) AND (p.is_active IS TRUE))))));

create policy "business_supply_listings_managers_update" on "public"."business_supply_listings" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_supply_listings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))) with check (((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = business_supply_listings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))) AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = business_supply_listings.product_id) AND (p.organization_id = business_supply_listings.organization_id) AND (p.is_active IS TRUE))))));

create policy "customers_insert_staff" on "public"."customers" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = customers.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "customers_select_member" on "public"."customers" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = customers.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));

create policy "customers_update_staff" on "public"."customers" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = customers.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = customers.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "demand_matches_buyer_or_supplier_read" on "public"."demand_matches" for SELECT to "authenticated" using ((private.is_demand_owner(demand_id) OR private.is_network_workspace_member(organization_id)));

create policy "demand_requests_owner_insert" on "public"."demand_requests" for INSERT to "authenticated" with check ((( SELECT auth.uid() AS uid) = user_id));

create policy "demand_requests_owner_or_matched_supplier_read" on "public"."demand_requests" for SELECT to "authenticated" using (private.can_view_demand(id));

create policy "network_notifications_recipient_mark_read" on "public"."network_notifications" for UPDATE to "authenticated" using ((recipient_user_id = ( SELECT auth.uid() AS uid))) with check ((recipient_user_id = ( SELECT auth.uid() AS uid)));

create policy "network_notifications_recipient_read" on "public"."network_notifications" for SELECT to "authenticated" using ((recipient_user_id = ( SELECT auth.uid() AS uid)));

create policy "order_items_insert_staff" on "public"."order_items" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = order_items.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "order_items_select_member" on "public"."order_items" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = order_items.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));

create policy "order_items_update_staff" on "public"."order_items" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = order_items.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = order_items.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "orders_insert_staff" on "public"."orders" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = orders.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "orders_select_member" on "public"."orders" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = orders.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));

create policy "orders_update_staff" on "public"."orders" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = orders.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = orders.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "organization_members_select_self" on "public"."organization_members" for SELECT to "authenticated" using ((user_id = ( SELECT auth.uid() AS uid)));

create policy "organizations_insert_creator" on "public"."organizations" for INSERT to "authenticated" with check ((created_by = ( SELECT auth.uid() AS uid)));

create policy "organizations_select_member" on "public"."organizations" for SELECT to "authenticated" using (((created_by = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = organizations.id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));

create policy "organizations_update_creator" on "public"."organizations" for UPDATE to "authenticated" using ((created_by = ( SELECT auth.uid() AS uid))) with check ((created_by = ( SELECT auth.uid() AS uid)));

create policy "products_insert_manager" on "public"."products" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = products.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "products_public_read_published_storefront" on "public"."products" for SELECT to "anon" using (((is_active IS TRUE) AND (EXISTS ( SELECT 1
   FROM storefront_settings sf
  WHERE ((sf.organization_id = products.organization_id) AND (sf.is_published IS TRUE))))));

create policy "products_select_member" on "public"."products" for SELECT to "authenticated" using (((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = products.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))) OR ((is_active IS TRUE) AND (EXISTS ( SELECT 1
   FROM storefront_settings sf
  WHERE ((sf.organization_id = products.organization_id) AND (sf.is_published IS TRUE)))))));

create policy "products_update_manager" on "public"."products" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = products.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = products.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "profiles_insert_self" on "public"."profiles" for INSERT to "authenticated" with check ((id = ( SELECT auth.uid() AS uid)));

create policy "profiles_select_self" on "public"."profiles" for SELECT to "authenticated" using ((id = ( SELECT auth.uid() AS uid)));

create policy "profiles_update_self" on "public"."profiles" for UPDATE to "authenticated" using ((id = ( SELECT auth.uid() AS uid))) with check ((id = ( SELECT auth.uid() AS uid)));

create policy "stock_movements_insert_staff" on "public"."stock_movements" for INSERT to "authenticated" with check (((recorded_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = stock_movements.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text])))))));

create policy "stock_movements_select_member" on "public"."stock_movements" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = stock_movements.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid))))));

create policy "storefront_order_requests_members_read" on "public"."storefront_order_requests" for SELECT to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_order_requests.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "storefront_order_requests_members_update" on "public"."storefront_order_requests" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_order_requests.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_order_requests.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text]))))));

create policy "storefront_order_requests_public_insert" on "public"."storefront_order_requests" for INSERT to "anon" with check ((EXISTS ( SELECT 1
   FROM storefront_settings sf
  WHERE ((sf.organization_id = storefront_order_requests.organization_id) AND (sf.is_published IS TRUE)))));

create policy "storefront_managers_insert" on "public"."storefront_settings" for INSERT to "authenticated" with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_settings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "storefront_managers_update" on "public"."storefront_settings" for UPDATE to "authenticated" using ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_settings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))) with check ((EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_settings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)) AND (om.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))));

create policy "storefront_members_read" on "public"."storefront_settings" for SELECT to "authenticated" using (((is_published IS TRUE) OR (EXISTS ( SELECT 1
   FROM organization_members om
  WHERE ((om.organization_id = storefront_settings.organization_id) AND (om.user_id = ( SELECT auth.uid() AS uid)))))));

create policy "storefront_public_read_published" on "public"."storefront_settings" for SELECT to "anon" using ((is_published IS TRUE));

create policy "supplier_offers_buyer_or_supplier_read" on "public"."supplier_offers" for SELECT to "authenticated" using ((private.is_demand_owner(demand_id) OR private.is_network_workspace_member(organization_id)));

create policy "supplier_offers_matched_supplier_insert" on "public"."supplier_offers" for INSERT to "authenticated" with check ((private.can_manage_network_workspace(organization_id) AND (EXISTS ( SELECT 1
   FROM ((demand_matches dm
     JOIN business_supply_listings l ON ((l.id = dm.listing_id)))
     JOIN demand_requests dr ON ((dr.id = dm.demand_id)))
  WHERE ((dm.id = supplier_offers.demand_match_id) AND (dm.demand_id = supplier_offers.demand_id) AND (dm.listing_id = supplier_offers.listing_id) AND (dm.organization_id = supplier_offers.organization_id) AND (l.organization_id = supplier_offers.organization_id) AND (l.is_active IS TRUE) AND (dr.status = 'open'::text))))));

create policy "trade_agreements_participant_read" on "public"."trade_agreements" for SELECT to "authenticated" using (((buyer_user_id = ( SELECT auth.uid() AS uid)) OR private.is_network_workspace_member(supplier_organization_id)));

create policy "Workspace managers delete product photos" on "storage"."objects" for DELETE to "authenticated" using (((bucket_id = 'product-images'::text) AND (EXISTS ( SELECT 1
   FROM organization_members m
  WHERE (((m.organization_id)::text = (storage.foldername(objects.name))[1]) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))));

create policy "Workspace managers replace product photos" on "storage"."objects" for UPDATE to "authenticated" using (((bucket_id = 'product-images'::text) AND (EXISTS ( SELECT 1
   FROM organization_members m
  WHERE (((m.organization_id)::text = (storage.foldername(objects.name))[1]) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text]))))))) with check (((bucket_id = 'product-images'::text) AND (EXISTS ( SELECT 1
   FROM organization_members m
  WHERE (((m.organization_id)::text = (storage.foldername(objects.name))[1]) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))));

create policy "Workspace managers upload product photos" on "storage"."objects" for INSERT to "authenticated" with check (((bucket_id = 'product-images'::text) AND ((storage.foldername(name))[1] IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM organization_members m
  WHERE (((m.organization_id)::text = (storage.foldername(objects.name))[1]) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))));

revoke all on function private."add_organization_creator_as_owner"() from public;

revoke all on function private."add_organization_creator_as_owner"() from "anon";

revoke all on function private."add_organization_creator_as_owner"() from "authenticated";

revoke all on function private."add_organization_creator_as_owner"() from "service_role";

revoke all on function private."can_manage_network_workspace"(uuid) from public;

revoke all on function private."can_manage_network_workspace"(uuid) from "anon";

revoke all on function private."can_manage_network_workspace"(uuid) from "authenticated";

revoke all on function private."can_manage_network_workspace"(uuid) from "service_role";

grant execute on function private."can_manage_network_workspace"(uuid) to "authenticated";

revoke all on function private."can_view_demand"(uuid) from public;

revoke all on function private."can_view_demand"(uuid) from "anon";

revoke all on function private."can_view_demand"(uuid) from "authenticated";

revoke all on function private."can_view_demand"(uuid) from "service_role";

grant execute on function private."can_view_demand"(uuid) to "authenticated";

revoke all on function private."cancel_trade_agreement"(uuid, text) from public;

revoke all on function private."cancel_trade_agreement"(uuid, text) from "anon";

revoke all on function private."cancel_trade_agreement"(uuid, text) from "authenticated";

revoke all on function private."cancel_trade_agreement"(uuid, text) from "service_role";

grant execute on function private."cancel_trade_agreement"(uuid, text) to "authenticated";

revoke all on function private."confirm_trade_agreement"(uuid) from public;

revoke all on function private."confirm_trade_agreement"(uuid) from "anon";

revoke all on function private."confirm_trade_agreement"(uuid) from "authenticated";

revoke all on function private."confirm_trade_agreement"(uuid) from "service_role";

grant execute on function private."confirm_trade_agreement"(uuid) to "authenticated";

revoke all on function private."confirm_trade_receipt"(uuid) from public;

revoke all on function private."confirm_trade_receipt"(uuid) from "anon";

revoke all on function private."confirm_trade_receipt"(uuid) from "authenticated";

revoke all on function private."confirm_trade_receipt"(uuid) from "service_role";

grant execute on function private."confirm_trade_receipt"(uuid) to "authenticated";

revoke all on function private."create_demand_matches"() from public;

revoke all on function private."create_demand_matches"() from "anon";

revoke all on function private."create_demand_matches"() from "authenticated";

revoke all on function private."create_demand_matches"() from "service_role";

revoke all on function private."dispatch_trade_agreement"(uuid) from public;

revoke all on function private."dispatch_trade_agreement"(uuid) from "anon";

revoke all on function private."dispatch_trade_agreement"(uuid) from "authenticated";

revoke all on function private."dispatch_trade_agreement"(uuid) from "service_role";

grant execute on function private."dispatch_trade_agreement"(uuid) to "authenticated";

revoke all on function private."guard_business_supply_listing_stock"() from public;

revoke all on function private."guard_business_supply_listing_stock"() from "anon";

revoke all on function private."guard_business_supply_listing_stock"() from "authenticated";

revoke all on function private."guard_business_supply_listing_stock"() from "service_role";

revoke all on function private."guard_storefront_order_request_update"() from public;

revoke all on function private."guard_storefront_order_request_update"() from "anon";

revoke all on function private."guard_storefront_order_request_update"() from "authenticated";

revoke all on function private."guard_storefront_order_request_update"() from "service_role";

revoke all on function private."guard_supplier_offer_insert"() from public;

revoke all on function private."guard_supplier_offer_insert"() from "anon";

revoke all on function private."guard_supplier_offer_insert"() from "authenticated";

revoke all on function private."guard_supplier_offer_insert"() from "service_role";

revoke all on function private."guard_trade_reserved_stock_movement"() from public;

revoke all on function private."guard_trade_reserved_stock_movement"() from "anon";

revoke all on function private."guard_trade_reserved_stock_movement"() from "authenticated";

revoke all on function private."guard_trade_reserved_stock_movement"() from "service_role";

revoke all on function private."is_demand_owner"(uuid) from public;

revoke all on function private."is_demand_owner"(uuid) from "anon";

revoke all on function private."is_demand_owner"(uuid) from "authenticated";

revoke all on function private."is_demand_owner"(uuid) from "service_role";

grant execute on function private."is_demand_owner"(uuid) to "authenticated";

revoke all on function private."is_network_workspace_member"(uuid) from public;

revoke all on function private."is_network_workspace_member"(uuid) from "anon";

revoke all on function private."is_network_workspace_member"(uuid) from "authenticated";

revoke all on function private."is_network_workspace_member"(uuid) from "service_role";

grant execute on function private."is_network_workspace_member"(uuid) to "authenticated";

revoke all on function private."match_demand_to_listing"(uuid, uuid) from public;

revoke all on function private."match_demand_to_listing"(uuid, uuid) from "anon";

revoke all on function private."match_demand_to_listing"(uuid, uuid) from "authenticated";

revoke all on function private."match_demand_to_listing"(uuid, uuid) from "service_role";

revoke all on function private."match_open_demands_after_listing_change"() from public;

revoke all on function private."match_open_demands_after_listing_change"() from "anon";

revoke all on function private."match_open_demands_after_listing_change"() from "authenticated";

revoke all on function private."match_open_demands_after_listing_change"() from "service_role";

revoke all on function private."match_open_demands_after_profile_publish"() from public;

revoke all on function private."match_open_demands_after_profile_publish"() from "anon";

revoke all on function private."match_open_demands_after_profile_publish"() from "authenticated";

revoke all on function private."match_open_demands_after_profile_publish"() from "service_role";

revoke all on function private."match_open_demands_after_profile_publish_match"(uuid) from public;

revoke all on function private."match_open_demands_after_profile_publish_match"(uuid) from "anon";

revoke all on function private."match_open_demands_after_profile_publish_match"(uuid) from "authenticated";

revoke all on function private."match_open_demands_after_profile_publish_match"(uuid) from "service_role";

revoke all on function private."notify_buyer_of_supplier_offer"() from public;

revoke all on function private."notify_buyer_of_supplier_offer"() from "anon";

revoke all on function private."notify_buyer_of_supplier_offer"() from "authenticated";

revoke all on function private."notify_buyer_of_supplier_offer"() from "service_role";

revoke all on function private."notify_supplier_of_new_match"() from public;

revoke all on function private."notify_supplier_of_new_match"() from "anon";

revoke all on function private."notify_supplier_of_new_match"() from "authenticated";

revoke all on function private."notify_supplier_of_new_match"() from "service_role";

revoke all on function private."notify_trade_agreement_status"() from public;

revoke all on function private."notify_trade_agreement_status"() from "anon";

revoke all on function private."notify_trade_agreement_status"() from "authenticated";

revoke all on function private."notify_trade_agreement_status"() from "service_role";

revoke all on function private."prepare_storefront_order_request"() from public;

revoke all on function private."prepare_storefront_order_request"() from "anon";

revoke all on function private."prepare_storefront_order_request"() from "authenticated";

revoke all on function private."prepare_storefront_order_request"() from "service_role";

revoke all on function private."reconcile_network_listing_after_stock_change"() from public;

revoke all on function private."reconcile_network_listing_after_stock_change"() from "anon";

revoke all on function private."reconcile_network_listing_after_stock_change"() from "authenticated";

revoke all on function private."reconcile_network_listing_after_stock_change"() from "service_role";

revoke all on function private."reconcile_network_listing_stock"(uuid, uuid) from public;

revoke all on function private."reconcile_network_listing_stock"(uuid, uuid) from "anon";

revoke all on function private."reconcile_network_listing_stock"(uuid, uuid) from "authenticated";

revoke all on function private."reconcile_network_listing_stock"(uuid, uuid) from "service_role";

revoke all on function private."refresh_network_listing_product"() from public;

revoke all on function private."refresh_network_listing_product"() from "anon";

revoke all on function private."refresh_network_listing_product"() from "authenticated";

revoke all on function private."refresh_network_listing_product"() from "service_role";

revoke all on function private."respond_trade_agreement"(uuid, boolean, text) from public;

revoke all on function private."respond_trade_agreement"(uuid, boolean, text) from "anon";

revoke all on function private."respond_trade_agreement"(uuid, boolean, text) from "authenticated";

revoke all on function private."respond_trade_agreement"(uuid, boolean, text) from "service_role";

grant execute on function private."respond_trade_agreement"(uuid, boolean, text) to "authenticated";

revoke all on function private."select_trade_offer"(uuid) from public;

revoke all on function private."select_trade_offer"(uuid) from "anon";

revoke all on function private."select_trade_offer"(uuid) from "authenticated";

revoke all on function private."select_trade_offer"(uuid) from "service_role";

grant execute on function private."select_trade_offer"(uuid) to "authenticated";

revoke all on function private."sync_network_listing_product"() from public;

revoke all on function private."sync_network_listing_product"() from "anon";

revoke all on function private."sync_network_listing_product"() from "authenticated";

revoke all on function private."sync_network_listing_product"() from "service_role";

revoke all on function public."cancel_trade_agreement"(uuid, text) from public;

revoke all on function public."cancel_trade_agreement"(uuid, text) from "anon";

revoke all on function public."cancel_trade_agreement"(uuid, text) from "authenticated";

revoke all on function public."cancel_trade_agreement"(uuid, text) from "service_role";

grant execute on function public."cancel_trade_agreement"(uuid, text) to "authenticated";

revoke all on function public."confirm_trade_agreement"(uuid) from public;

revoke all on function public."confirm_trade_agreement"(uuid) from "anon";

revoke all on function public."confirm_trade_agreement"(uuid) from "authenticated";

revoke all on function public."confirm_trade_agreement"(uuid) from "service_role";

grant execute on function public."confirm_trade_agreement"(uuid) to "authenticated";

revoke all on function public."confirm_trade_receipt"(uuid) from public;

revoke all on function public."confirm_trade_receipt"(uuid) from "anon";

revoke all on function public."confirm_trade_receipt"(uuid) from "authenticated";

revoke all on function public."confirm_trade_receipt"(uuid) from "service_role";

grant execute on function public."confirm_trade_receipt"(uuid) to "authenticated";

revoke all on function public."create_order"(uuid, uuid, uuid, jsonb, text) from public;

revoke all on function public."create_order"(uuid, uuid, uuid, jsonb, text) from "anon";

revoke all on function public."create_order"(uuid, uuid, uuid, jsonb, text) from "authenticated";

revoke all on function public."create_order"(uuid, uuid, uuid, jsonb, text) from "service_role";

grant execute on function public."create_order"(uuid, uuid, uuid, jsonb, text) to "authenticated";

revoke all on function public."dispatch_trade_agreement"(uuid) from public;

revoke all on function public."dispatch_trade_agreement"(uuid) from "anon";

revoke all on function public."dispatch_trade_agreement"(uuid) from "authenticated";

revoke all on function public."dispatch_trade_agreement"(uuid) from "service_role";

grant execute on function public."dispatch_trade_agreement"(uuid) to "authenticated";

revoke all on function public."list_my_demand_requests"() from public;

revoke all on function public."list_my_demand_requests"() from "anon";

revoke all on function public."list_my_demand_requests"() from "authenticated";

revoke all on function public."list_my_demand_requests"() from "service_role";

grant execute on function public."list_my_demand_requests"() to "authenticated";

revoke all on function public."manage_storefront_order_request"(uuid, text) from public;

revoke all on function public."manage_storefront_order_request"(uuid, text) from "anon";

revoke all on function public."manage_storefront_order_request"(uuid, text) from "authenticated";

revoke all on function public."manage_storefront_order_request"(uuid, text) from "service_role";

grant execute on function public."manage_storefront_order_request"(uuid, text) to "authenticated";

revoke all on function public."respond_trade_agreement"(uuid, boolean, text) from public;

revoke all on function public."respond_trade_agreement"(uuid, boolean, text) from "anon";

revoke all on function public."respond_trade_agreement"(uuid, boolean, text) from "authenticated";

revoke all on function public."respond_trade_agreement"(uuid, boolean, text) from "service_role";

grant execute on function public."respond_trade_agreement"(uuid, boolean, text) to "authenticated";

revoke all on function public."select_trade_offer"(uuid) from public;

revoke all on function public."select_trade_offer"(uuid) from "anon";

revoke all on function public."select_trade_offer"(uuid) from "authenticated";

revoke all on function public."select_trade_offer"(uuid) from "service_role";

grant execute on function public."select_trade_offer"(uuid) to "authenticated";

revoke all on function public."submit_storefront_order_request"(text, uuid, text, text, text, jsonb) from public;

revoke all on function public."submit_storefront_order_request"(text, uuid, text, text, text, jsonb) from "anon";

revoke all on function public."submit_storefront_order_request"(text, uuid, text, text, text, jsonb) from "authenticated";

revoke all on function public."submit_storefront_order_request"(text, uuid, text, text, text, jsonb) from "service_role";

grant execute on function public."submit_storefront_order_request"(text, uuid, text, text, text, jsonb) to "anon";

revoke all privileges on all tables in schema public from anon, authenticated, service_role;

grant SELECT on table public."audit_events" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."audit_events" to "service_role";

grant INSERT, SELECT, UPDATE on table public."business_network_profiles" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."business_network_profiles" to "service_role";

grant INSERT, SELECT, UPDATE on table public."business_supply_listings" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."business_supply_listings" to "service_role";

grant SELECT on table public."customers" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."customers" to "service_role";

grant SELECT on table public."demand_matches" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."demand_matches" to "service_role";

grant REFERENCES, TRIGGER, TRUNCATE on table public."demand_requests" to "service_role";

grant REFERENCES, TRIGGER, TRUNCATE on table public."network_notifications" to "service_role";

grant SELECT on table public."order_items" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."order_items" to "service_role";

grant SELECT on table public."orders" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."orders" to "service_role";

grant SELECT on table public."organization_members" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."organization_members" to "service_role";

grant SELECT on table public."organizations" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."organizations" to "service_role";

grant INSERT, SELECT, UPDATE on table public."products" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."products" to "service_role";

grant SELECT on table public."profiles" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."profiles" to "service_role";

grant SELECT on table public."stock_movements" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."stock_movements" to "service_role";

grant SELECT on table public."storefront_order_requests" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."storefront_order_requests" to "service_role";

grant SELECT on table public."storefront_settings" to "anon";

grant INSERT, SELECT, UPDATE on table public."storefront_settings" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."storefront_settings" to "service_role";

grant INSERT, SELECT on table public."supplier_offers" to "authenticated";

grant REFERENCES, TRIGGER, TRUNCATE on table public."supplier_offers" to "service_role";

grant REFERENCES, TRIGGER, TRUNCATE on table public."trade_agreements" to "service_role";

alter default privileges for role postgres in schema public revoke all privileges on tables from anon, authenticated, service_role;

alter default privileges for role postgres in schema public grant truncate, references, trigger, maintain on tables to anon, authenticated, service_role;

alter default privileges for role postgres in schema public revoke all privileges on functions from public, anon, authenticated, service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('product-images','product-images',true,5242880,array['image/jpeg', 'image/png', 'image/webp']::text[]) on conflict (id) do nothing;

-- Required by XiAV's authenticated self-profile upsert; self-only RLS remains authoritative.
grant insert, update on table public."profiles" to authenticated;

-- Authenticated server actions use direct inserts; existing RLS policies enforce ownership and membership.
grant insert on table public."organizations" to authenticated;
grant insert on table public."customers" to authenticated;
grant insert on table public."stock_movements" to authenticated;

-- Create a product and its optional opening stock as one atomic, authenticated operation.
-- SECURITY INVOKER keeps the caller's grants and existing RLS policies in force.
create or replace function public.create_product_with_opening_stock(
  p_organization_id uuid,
  p_sku text,
  p_name text,
  p_category text,
  p_unit text,
  p_cost_price numeric,
  p_selling_price numeric,
  p_reorder_level numeric,
  p_initial_quantity numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_product public.products%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = v_user_id
      and om.role in ('owner', 'admin', 'manager')
  ) then
    raise exception 'You do not have permission to add products to this workspace';
  end if;

  if p_sku is null or char_length(btrim(p_sku)) not between 1 and 80
     or p_name is null or char_length(btrim(p_name)) not between 1 and 180
     or (p_category is not null and char_length(p_category) > 100)
     or p_unit is null or char_length(btrim(p_unit)) not between 1 and 24
     or p_selling_price is null or p_selling_price < 0
     or (p_cost_price is not null and p_cost_price < 0)
     or p_reorder_level is null or p_reorder_level < 0
     or p_initial_quantity is null or p_initial_quantity < 0
     or p_initial_quantity > 1000000000 then
    raise exception 'Product details or opening quantity are invalid';
  end if;

  insert into public.products (
    organization_id, sku, name, category, unit,
    cost_price, selling_price, reorder_level, is_active
  )
  values (
    p_organization_id, btrim(p_sku), btrim(p_name),
    nullif(btrim(coalesce(p_category, '')), ''),
    btrim(p_unit), p_cost_price, p_selling_price, p_reorder_level, true
  )
  returning * into v_product;

  if p_initial_quantity > 0 then
    insert into public.stock_movements (
      organization_id, product_id, movement_type, quantity_delta, note, recorded_by
    )
    values (
      p_organization_id, v_product.id, 'opening_balance', p_initial_quantity,
      'Opening stock recorded when this product was created in XiAV.',
      v_user_id
    );
  end if;

  return jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'sku', v_product.sku,
    'unit', v_product.unit,
    'initial_quantity', p_initial_quantity
  );
end;
$function$;

revoke all on function public.create_product_with_opening_stock(uuid,text,text,text,text,numeric,numeric,numeric,numeric) from public, anon;
grant execute on function public.create_product_with_opening_stock(uuid,text,text,text,text,numeric,numeric,numeric,numeric) to authenticated;
