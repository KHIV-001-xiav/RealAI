-- Public storefront RLS already restricts product rows to active items
-- belonging to published storefronts. Permit the public filter column only.
grant select (is_active) on public.products to anon;
