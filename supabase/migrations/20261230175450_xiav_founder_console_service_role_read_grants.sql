-- XiAV Founder Console: grant the server-side service role read access to
-- platform metrics and the founder allowlist.
--
-- These tables keep RLS enabled. No privileges are granted to anon or PUBLIC.
-- The service role key is used only from server-only code and founder pages
-- perform their own founder authorization before querying these metrics.

GRANT SELECT ON TABLE
  public.profiles,
  public.organizations,
  public.products,
  public.orders,
  public.site_feedback,
  public.xiav_platform_admins
TO service_role;
