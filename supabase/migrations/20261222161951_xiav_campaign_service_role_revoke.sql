-- The marketing API uses the signed-in user's RLS-scoped client.
-- No service-role access is required for the campaign library.
revoke all privileges on table public.marketing_campaigns from service_role;
