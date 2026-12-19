-- Enable the authenticated direct-write operations used by XiAV's server actions.
-- Existing RLS policies continue to enforce creator and workspace membership/role rules.
GRANT INSERT ON TABLE public.organizations TO authenticated;
GRANT INSERT ON TABLE public.customers TO authenticated;
GRANT INSERT ON TABLE public.stock_movements TO authenticated;
