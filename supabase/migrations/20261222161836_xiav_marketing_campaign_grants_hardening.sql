-- Keep campaign library privileges narrowly scoped.
-- Authenticated members rely on the table's RLS policies; anon and PUBLIC get no access.
revoke all privileges on table public.marketing_campaigns from public, anon, authenticated;
grant select, insert, update on table public.marketing_campaigns to authenticated;
