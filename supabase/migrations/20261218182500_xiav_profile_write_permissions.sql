-- Allow authenticated users to create and maintain only their own profile rows.
-- Row ownership remains enforced by profiles_insert_self / profiles_update_self RLS.
GRANT INSERT, UPDATE ON TABLE public.profiles TO authenticated;
