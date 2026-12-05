-- The RLS insert policy already limits product creation to workspace owners, admins and managers.
-- This table grant lets authenticated users reach that policy; RLS remains the row-level gate.
grant insert on table public.products to authenticated;
