-- Token-based public order pages/actions run through server-side RPC calls.
-- The database functions validate their own unguessable public tokens; do not
-- expose SECURITY DEFINER RPC execution directly to anon/authenticated clients.
revoke all on function public.buyer_confirm_receipt(text) from public, anon, authenticated;
grant execute on function public.buyer_confirm_receipt(text) to service_role;

revoke all on function public.buyer_report_problem(text, text) from public, anon, authenticated;
grant execute on function public.buyer_report_problem(text, text) to service_role;

revoke all on function public.get_public_delivery(text) from public, anon, authenticated;
grant execute on function public.get_public_delivery(text) to service_role;

revoke all on function public.get_public_receipt(text) from public, anon, authenticated;
grant execute on function public.get_public_receipt(text) to service_role;

revoke all on function public.get_public_supply(text) from public, anon, authenticated;
grant execute on function public.get_public_supply(text) to service_role;

revoke all on function public.get_public_track(text) from public, anon, authenticated;
grant execute on function public.get_public_track(text) to service_role;

revoke all on function public.rider_update_delivery(text, text) from public, anon, authenticated;
grant execute on function public.rider_update_delivery(text, text) to service_role;

revoke all on function public.supplier_respond_purchase_order(text, text, date, text) from public, anon, authenticated;
grant execute on function public.supplier_respond_purchase_order(text, text, date, text) to service_role;
