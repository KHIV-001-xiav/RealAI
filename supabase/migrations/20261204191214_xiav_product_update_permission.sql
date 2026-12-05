-- Product photo updates are protected by products_update_manager RLS.
-- Grant the SQL operation so authenticated workspace managers can reach that policy.
grant update on table public.products to authenticated;
